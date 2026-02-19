import express from 'express';
import User from '../models/User.js';
import GameStats from '../models/GameStats.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import Task from '../models/Task.js';
import Achievement from '../models/Achievement.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import { protect, requireInternalOrAdmin } from '../middleware/auth.js';
import { checkAchievements, getAllAchievements, ACHIEVEMENTS } from '../utils/achievements.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getUtcDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

const TICKET_SHOP_COIN_COST = Math.max(1, getNumber(process.env.TICKET_SHOP_COIN_COST, 100));
const TICKET_SHOP_DAILY_LIMIT = Math.max(1, getNumber(process.env.TICKET_SHOP_DAILY_LIMIT, 3));
const TICKET_SHOP_MAX_PER_REQUEST = Math.max(1, getNumber(process.env.TICKET_SHOP_MAX_PER_REQUEST, 5));

const getTodayKey = (date = new Date()) => date.toISOString().slice(0, 10);

const getMonthKey = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

const getIsoWeek = (date = new Date()) => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return { year: d.getUTCFullYear(), week: weekNo };
};

const getPeriodKey = (type, date = new Date()) => {
  if (type === 'daily') return getTodayKey(date);
  if (type === 'weekly') {
    const { year, week } = getIsoWeek(date);
    return `${year}-${String(week).padStart(2, '0')}`;
  }
  if (type === 'monthly') return getMonthKey(date);
  return null;
};

const getUsername = (user) =>
  user.telegramUsername || user.username || user.telegramFirstName || 'Player';

const getTelegramId = (user) => (user.telegramId ? String(user.telegramId) : null);

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';

const normalizeChatId = (username) => {
  if (!username) return null;
  return username.startsWith('@') ? username : `@${username}`;
};

const verifyTelegramMembership = async (chatUsername, telegramId) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return { ok: false, reason: 'bot_not_configured' };
  }

  const chatId = normalizeChatId(chatUsername);
  if (!chatId) {
    return { ok: false, reason: 'chat_not_configured' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, user_id: telegramId })
    });

    const data = await response.json();
    if (!data?.ok) {
      return { ok: false, reason: data?.description || 'telegram_error' };
    }

    const status = data?.result?.status || 'unknown';
    const isMember = ['member', 'administrator', 'creator'].includes(status);
    return { ok: isMember, status };
  } catch (error) {
    return { ok: false, reason: error.message };
  }
};

const logSuspicious = async (req, user, reason, context = {}) => {
  try {
    await SuspiciousLog.create({
      telegramId: getTelegramId(user),
      reason,
      context,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
  } catch (error) {
    console.warn('Suspicious log failed:', error);
  }
};


const generateReferralCode = () => {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
};

const generateUniqueReferralCode = async () => {
  let code = generateReferralCode();
  let exists = await User.findOne({ referralCode: code });
  while (exists) {
    code = generateReferralCode();
    exists = await User.findOne({ referralCode: code });
  }
  return code;
};

/**
 * @route   GET /api/user/profile
 * @desc    Get user profile
 * @access  Private
 */
router.get('/profile', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    res.json(user);
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/ton-wallet
 * @desc    Link TON wallet address
 * @access  Private
 */
router.post('/ton-wallet', protect, async (req, res) => {
  try {
    const { address, provider } = req.body;
    if (!address) {
      return res.status(400).json({ message: 'Wallet address required' });
    }

    const user = await User.findById(req.user._id);
    user.tonWalletAddress = address;
    user.tonWalletProvider = provider || null;
    user.tonWalletLinkedAt = new Date();
    await user.save();

    res.json({ success: true, tonWalletAddress: user.tonWalletAddress });
  } catch (error) {
    console.error('Link TON wallet error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   DELETE /api/user/ton-wallet
 * @desc    Unlink TON wallet address
 * @access  Private
 */
router.delete('/ton-wallet', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    user.tonWalletAddress = null;
    user.tonWalletProvider = null;
    await user.save();

    res.json({ success: true, tonWalletAddress: null });
  } catch (error) {
    console.error('Unlink TON wallet error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   PUT /api/user/coins
 * @desc    Update user coins
 * @access  Private
 */
router.put('/coins', protect, requireInternalOrAdmin, async (req, res) => {
  try {
    const { amount, operation, reason } = req.body; // operation: 'add' or 'subtract'

    const parsedAmount = Number.parseInt(amount, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ message: 'Invalid amount' });
    }

    if (!['add', 'subtract'].includes(operation)) {
      return res.status(400).json({ message: 'Invalid operation' });
    }

    const user = await User.findById(req.user._id);
    
    if (operation === 'add') {
      user.coins += parsedAmount;
    } else if (operation === 'subtract') {
      user.coins = Math.max(0, user.coins - parsedAmount);
    }

    await user.save();
    const delta = operation === 'add' ? parsedAmount : -parsedAmount;
    if (delta) {
      await updateCoinLeaderboards(user, delta);
    }

    res.json({ coins: user.coins, reason: reason || null });
  } catch (error) {
    console.error('Update coins error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/retry/skip
 * @desc    Spend coins to skip retry cooldown
 * @access  Private
 */
router.post('/retry/skip', protect, async (req, res) => {
  try {
    const cost = getNumber(process.env.RETRY_SKIP_COIN_COST, 10);
    const user = await User.findById(req.user._id);

    if (user.coins < cost) {
      return res.status(400).json({ message: 'Insufficient coins' });
    }

    user.coins = Math.max(0, user.coins - cost);
    await user.save();
    await updateCoinLeaderboards(user, -cost);

    res.json({ coins: user.coins, cost });
  } catch (error) {
    console.error('Retry skip error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/tickets/buy
 * @desc    Spend coins to buy tickets
 * @access  Private
 */
router.post('/tickets/buy', protect, async (req, res) => {
  try {
    const requestedQuantity = getNumber(req.body?.quantity, 1);
    const quantity = Math.min(TICKET_SHOP_MAX_PER_REQUEST, Math.max(1, requestedQuantity));
    const user = await User.findById(req.user._id);

    const todayKey = getUtcDateKey();
    const shopStats = user.ticketShopStats || {};
    const lastPurchaseDate = shopStats.lastPurchaseDate || null;
    const purchasedToday = lastPurchaseDate === todayKey
      ? getNumber(shopStats.dailyPurchased, 0)
      : 0;

    const remainingToday = Math.max(0, TICKET_SHOP_DAILY_LIMIT - purchasedToday);
    if (remainingToday <= 0) {
      return res.status(400).json({
        message: 'Daily ticket shop limit reached',
        coins: user.coins,
        tickets: user.tickets,
        purchasedToday,
        dailyLimit: TICKET_SHOP_DAILY_LIMIT,
        costPerTicket: TICKET_SHOP_COIN_COST
      });
    }

    if (quantity > remainingToday) {
      return res.status(400).json({
        message: `You can buy only ${remainingToday} more ticket(s) today`,
        coins: user.coins,
        tickets: user.tickets,
        purchasedToday,
        dailyLimit: TICKET_SHOP_DAILY_LIMIT,
        costPerTicket: TICKET_SHOP_COIN_COST,
        remainingToday
      });
    }

    const totalCost = quantity * TICKET_SHOP_COIN_COST;
    if (user.coins < totalCost) {
      return res.status(400).json({
        message: 'Insufficient coins',
        coins: user.coins,
        tickets: user.tickets,
        requiredCoins: totalCost,
        costPerTicket: TICKET_SHOP_COIN_COST
      });
    }

    user.coins = Math.max(0, user.coins - totalCost);
    user.tickets = (user.tickets || 0) + quantity;
    user.ticketShopStats = {
      dailyPurchased: purchasedToday + quantity,
      lastPurchaseDate: todayKey
    };
    await user.save();
    await updateCoinLeaderboards(user, -totalCost);

    res.json({
      success: true,
      purchased: quantity,
      totalCost,
      costPerTicket: TICKET_SHOP_COIN_COST,
      coins: user.coins,
      tickets: user.tickets,
      purchasedToday: user.ticketShopStats.dailyPurchased,
      dailyLimit: TICKET_SHOP_DAILY_LIMIT,
      remainingToday: Math.max(0, TICKET_SHOP_DAILY_LIMIT - user.ticketShopStats.dailyPurchased)
    });
  } catch (error) {
    console.error('Buy tickets error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});


/**
 * @route   GET /api/user/tasks
 * @desc    Get available tasks
 * @access  Private
 */
router.get('/tasks', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const allTasks = await Task.find({ isActive: true }).sort({ order: 1 });

    // Get completed task IDs
    const completedTaskIds = user.completedTasks.map(t => t.taskId.toString());

    // Map tasks to include completion status
    const tasks = allTasks.map(task => ({
      _id: task._id,
      title: task.title,
      description: task.description,
      type: task.type,
      reward: task.reward,
      channelUsername: task.channelUsername,
      groupUsername: task.groupUsername,
      miniappUrl: task.miniappUrl,
      videoUrl: task.videoUrl,
      isCompleted: completedTaskIds.includes(task._id.toString())
    }));

    res.json(tasks);
  } catch (error) {
    console.error('Get tasks error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/complete-task
 * @desc    Complete a task and claim reward
 * @access  Private
 */
router.post('/complete-task', protect, async (req, res) => {
  try {
    const { taskId } = req.body;

    if (!taskId) {
      return res.status(400).json({ message: 'Task ID required' });
    }

    // Verify task exists
    const task = await Task.findById(taskId);
    if (!task || !task.isActive) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const user = await User.findById(req.user._id);

    // Check if task already completed
    const alreadyCompleted = user.completedTasks.some(
      t => t.taskId.toString() === taskId
    );

    if (alreadyCompleted) {
      return res.status(400).json({ message: 'Task already completed' });
    }

    if (['channel', 'group'].includes(task.type)) {
      const telegramId = getTelegramId(user);
      if (!telegramId) {
        return res.status(400).json({ message: 'Telegram account required' });
      }

      const chatUsername = task.type === 'channel'
        ? task.channelUsername
        : task.groupUsername;

      const verification = await verifyTelegramMembership(chatUsername, telegramId);
      if (!verification.ok) {
        await logSuspicious(req, user, 'task_verification_failed', {
          taskId,
          taskType: task.type,
          reason: verification.reason,
          status: verification.status
        });
        return res.status(403).json({ message: 'Task verification failed' });
      }
    }

    // Add task to completed tasks
    user.completedTasks.push({
      taskId,
      reward: task.reward,
      completedAt: new Date()
    });

    // Add reward coins
    user.coins += task.reward;

    await user.save();
    if (task.reward) {
      await updateCoinLeaderboards(user, task.reward);
    }

    // Increment task completion count
    task.completionCount += 1;
    await task.save();

    res.json({
      success: true,
      coins: user.coins,
      rewardEarned: task.reward,
      message: `Task completed! You earned ${task.reward} coins`
    });
  } catch (error) {
    console.error('Complete task error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/ad-task/reward
 * @desc    Claim daily ad task reward (limit resets daily)
 * @access  Private
 */
router.post('/ad-task/reward', protect, async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(410).json({ message: 'Use Monetag postback in production' });
    }

    const dailyLimit = getNumber(process.env.AD_TASK_DAILY_LIMIT, 5);
    const reward = getNumber(process.env.REWARD_AD_TASK, 10);
    const minIntervalMs = getNumber(process.env.AD_TASK_MIN_INTERVAL_MS, 15000);

    const user = await User.findById(req.user._id);
    const todayKey = getUtcDateKey();
    const lastKey = user.adTaskStats?.lastResetDate
      ? getUtcDateKey(user.adTaskStats.lastResetDate)
      : null;

    if (!user.adTaskStats) {
      user.adTaskStats = { dailyCount: 0, lastResetDate: new Date(), lastClaimedAt: null };
    }

    if (lastKey !== todayKey) {
      user.adTaskStats.dailyCount = 0;
      user.adTaskStats.lastResetDate = new Date();
    }

    if (user.adTaskStats.dailyCount >= dailyLimit) {
      return res.status(400).json({ message: 'Daily ad task limit reached' });
    }

    if (user.adTaskStats.lastClaimedAt) {
      const elapsed = Date.now() - new Date(user.adTaskStats.lastClaimedAt).getTime();
      if (elapsed < minIntervalMs) {
        await logSuspicious(req, user, 'ad_reward_too_fast', { elapsed, minIntervalMs });
        return res.status(429).json({ message: 'Please wait before claiming again' });
      }
    }

    user.adTaskStats.dailyCount += 1;
    user.adTaskStats.lastClaimedAt = new Date();
    user.coins += reward;
    await user.save();
    if (reward) {
      await updateCoinLeaderboards(user, reward);
    }

    res.json({
      success: true,
      coins: user.coins,
      rewardEarned: reward,
      dailyCount: user.adTaskStats.dailyCount,
      dailyLimit,
      remaining: Math.max(0, dailyLimit - user.adTaskStats.dailyCount)
    });
  } catch (error) {
    console.error('Ad task reward error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/ad-task/status
 * @desc    Get daily ad task status
 * @access  Private
 */
router.get('/ad-task/status', protect, async (req, res) => {
  try {
    const dailyLimit = getNumber(process.env.AD_TASK_DAILY_LIMIT, 5);
    const user = await User.findById(req.user._id);
    const todayKey = getUtcDateKey();
    const lastKey = user.adTaskStats?.lastResetDate
      ? getUtcDateKey(user.adTaskStats.lastResetDate)
      : null;

    if (!user.adTaskStats) {
      user.adTaskStats = { dailyCount: 0, lastResetDate: new Date(), lastClaimedAt: null };
    }

    if (lastKey !== todayKey) {
      user.adTaskStats.dailyCount = 0;
      user.adTaskStats.lastResetDate = new Date();
      await user.save();
    }

    res.json({
      dailyCount: user.adTaskStats.dailyCount,
      dailyLimit,
      remaining: Math.max(0, dailyLimit - user.adTaskStats.dailyCount)
    });
  } catch (error) {
    console.error('Ad task status error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});
/**
 * @route   GET /api/user/referral
 * @desc    Get referral info
 * @access  Private
 */
router.get('/referral', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user.referralCode) {
      user.referralCode = await generateUniqueReferralCode();
      await user.save();
    }

    res.json({
      referralCode: user.referralCode,
      referredBy: user.referredBy,
      totalReferrals: user.referralStats?.totalReferrals || 0,
      totalRewards: user.referralStats?.totalRewards || 0
    });
  } catch (error) {
    console.error('Get referral info error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/referral/apply
 * @desc    Apply referral code
 * @access  Private
 */
router.post('/referral/apply', protect, async (req, res) => {
  try {
    const { code } = req.body;

    if (!code) {
      return res.status(400).json({ message: 'Referral code required' });
    }

    const user = await User.findById(req.user._id);
    if (user.referredBy) {
      return res.status(400).json({ message: 'Referral already applied' });
    }

    const referrer = await User.findOne({ referralCode: code.toUpperCase() });
    if (!referrer) {
      return res.status(404).json({ message: 'Referral code not found' });
    }

    if (referrer._id.toString() === user._id.toString()) {
      return res.status(400).json({ message: 'Cannot use your own referral code' });
    }

    const referrerReward = getNumber(process.env.REWARD_REFERRER, 50);
    const referredReward = getNumber(process.env.REWARD_REFERRED, 20);

    user.referredBy = referrer._id;
    user.coins += referredReward;

    if (!referrer.referralStats) {
      referrer.referralStats = { totalReferrals: 0, totalRewards: 0 };
    }

    referrer.referralStats.totalReferrals += 1;
    referrer.referralStats.totalRewards += referrerReward;
    referrer.referrals.push({ userId: user._id });
    referrer.coins += referrerReward;

    await Promise.all([user.save(), referrer.save()]);
    if (referredReward) {
      await updateCoinLeaderboards(user, referredReward);
    }
    if (referrerReward) {
      await updateCoinLeaderboards(referrer, referrerReward);
    }

    res.json({
      success: true,
      coins: user.coins,
      referredReward,
      referrerReward
    });
  } catch (error) {
    console.error('Apply referral error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/completed-tasks
 * @desc    Get user's completed tasks
 * @access  Private
 */
router.get('/completed-tasks', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate('completedTasks.taskId');

    const completedTasks = user.completedTasks.map(ct => ({
      _id: ct.taskId._id,
      title: ct.taskId.title,
      reward: ct.reward,
      completedAt: ct.completedAt,
      type: ct.taskId.type
    }));

    res.json({
      totalCompleted: completedTasks.length,
      totalRewardsEarned: user.completedTasks.reduce((sum, ct) => sum + ct.reward, 0),
      completedTasks
    });
  } catch (error) {
    console.error('Get completed tasks error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/stats
 * @desc    Get user game stats
 * @access  Private
 */
router.get('/stats', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    const gameStats = await GameStats.findOne({ userId: req.user._id });

    res.json({
      totalGamesPlayed: user.totalGamesPlayed,
      totalWins: user.totalWins,
      totalLosses: user.totalLosses,
      winRate: user.totalGamesPlayed > 0 
        ? ((user.totalWins / user.totalGamesPlayed) * 100).toFixed(1)
        : 0,
      completedLevels: user.completedLevels.length,
      currentLevel: user.currentLevel,
      coins: user.coins,
      tickets: user.tickets || 0,
      stars: user.stars || 0,
      tonBalance: user.tonBalance || 0,
      tonPending: user.tonPending || 0,
      dailyPuzzleStats: user.dailyPuzzleStats,
      levelStats: gameStats ? gameStats.levelStats : []
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/achievements
 * @desc    Get user achievements
 * @access  Private
 */
router.get('/achievements', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    const unlockedAchievements = await Achievement.find({ userId: user._id });
    
    const unlockedMap = new Map();
    unlockedAchievements.forEach(achievement => {
      unlockedMap.set(achievement.achievementId, achievement);
    });

    // Check all achievements
    const { unlocked, progress } = checkAchievements(user);

    // Format response
    const achievements = getAllAchievements().map(achievement => ({
      id: achievement.id,
      title: achievement.title,
      description: achievement.description,
      icon: achievement.icon,
      category: achievement.category,
      unlocked: unlockedMap.has(achievement.id),
      unlockedAt: unlockedMap.get(achievement.id)?.unlockedAt || null,
      progress: progress[achievement.id] || { current: 0, max: 1, percentage: 0 }
    }));

    res.json({
      achievements,
      totalUnlocked: unlockedMap.size,
      totalAvailable: achievements.length
    });
  } catch (error) {
    console.error('Get achievements error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/achievements/check
 * @desc    Check and unlock new achievements
 * @access  Private
 */
router.post('/achievements/check', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    const existingAchievements = await Achievement.find({ userId: user._id });
    
    const alreadyUnlocked = new Set(
      existingAchievements.map(a => a.achievementId)
    );

    // Check all achievements
    const { unlocked } = checkAchievements(user);

    // Find newly unlocked achievements
    const newlyUnlocked = [];
    for (const achievementId of unlocked) {
      if (!alreadyUnlocked.has(achievementId)) {
        await Achievement.create({
          userId: user._id,
          achievementId,
          unlockedAt: new Date()
        });
        
        const achievement = ACHIEVEMENTS[achievementId.toUpperCase()];
        if (achievement) {
          newlyUnlocked.push({
            id: achievement.id,
            title: achievement.title,
            description: achievement.description,
            icon: achievement.icon
          });
        }
      }
    }

    res.json({
      newlyUnlocked,
      count: newlyUnlocked.length
    });
  } catch (error) {
    console.error('Check achievements error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/complete-onboarding
 * @desc    Mark user's onboarding as completed
 * @access  Protected
 */
router.post('/complete-onboarding', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.onboardingCompleted = true;
    await user.save();

    res.json({
      success: true,
      message: 'Onboarding completed',
      onboardingCompleted: user.onboardingCompleted
    });
  } catch (error) {
    console.error('Complete onboarding error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
