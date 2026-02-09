import express from 'express';
import User from '../models/User.js';
import GameStats from '../models/GameStats.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import Task from '../models/Task.js';
import Achievement from '../models/Achievement.js';
import { protect } from '../middleware/auth.js';
import { checkAchievements, getAllAchievements, ACHIEVEMENTS } from '../utils/achievements.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getUtcDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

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
 * @route   PUT /api/user/coins
 * @desc    Update user coins
 * @access  Private
 */
router.put('/coins', protect, async (req, res) => {
  try {
    const { amount, operation } = req.body; // operation: 'add' or 'subtract'

    const user = await User.findById(req.user._id);
    
    if (operation === 'add') {
      user.coins += amount;
    } else if (operation === 'subtract') {
      user.coins = Math.max(0, user.coins - amount);
    }

    await user.save();
    const delta = operation === 'add' ? amount : -amount;
    if (delta) {
      await updateCoinLeaderboards(user, delta);
    }

    res.json({ coins: user.coins });
  } catch (error) {
    console.error('Update coins error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/game-completion
 * @desc    Record game completion and verify
 * @access  Private
 */
router.post('/game-completion', protect, async (req, res) => {
  try {
    const { level, moves, targetReached, gridState, hintUsed, solutionAdViewed } = req.body;
    const baseReward = getNumber(process.env.REWARD_GAME_WIN, 12);
    const hintPenalty = getNumber(process.env.REWARD_HINT_PENALTY, 5);
    const coinsEarned = hintUsed && !solutionAdViewed
      ? Math.max(0, baseReward - hintPenalty)
      : baseReward;

    // Validate required fields
    if (!level || typeof targetReached !== 'boolean' || !gridState) {
      return res.status(400).json({ message: 'Invalid game completion data' });
    }

    // Backend verification - validate that user actually completed the game
    // Check move count is reasonable (between 1 and 10 for a valid game)
    if (moves < 1 || moves > 10) {
      return res.status(400).json({ message: 'Invalid move count' });
    }

    // Verify target was actually reached
    if (!targetReached) {
      return res.status(400).json({ message: 'Game not completed' });
    }

    const user = await User.findById(req.user._id);
    
    user.totalGamesPlayed += 1;
    user.totalWins += 1;
    user.coins += coinsEarned;
    
    // Add to completed levels if not already completed
    if (!user.completedLevels.includes(level)) {
      user.completedLevels.push(level);
    }
    
    // Update current level
    if (level >= user.currentLevel) {
      user.currentLevel = level + 1;
      user.level = user.currentLevel;
    }

    await user.save();
    if (coinsEarned) {
      await updateCoinLeaderboards(user, coinsEarned);
    }

    // Update game stats
    let stats = await GameStats.findOne({ userId: user._id });
    
    if (!stats) {
      stats = await GameStats.create({ userId: user._id, levelStats: [] });
    }

    const levelStat = stats.levelStats.find(s => s.level === level);
    if (levelStat) {
      levelStat.attempts += 1;
      levelStat.wins += 1;
      levelStat.lastPlayed = new Date();
    } else {
      stats.levelStats.push({
        level,
        attempts: 1,
        wins: 1,
        losses: 0,
        lastPlayed: new Date()
      });
    }

    await stats.save();

    // Update leaderboards on win
    const telegramId = getTelegramId(user);
    if (telegramId) {
      const username = getUsername(user);
      const dailyKey = getPeriodKey('daily');

      await LeaderboardEntry.updateOne(
        { type: 'daily', periodKey: dailyKey, telegramId },
        {
          $setOnInsert: {
            type: 'daily',
            periodKey: dailyKey,
            telegramId,
            username
          },
          $inc: { score: 1 }
        },
        { upsert: true }
      );

      const weeklyKey = getPeriodKey('weekly');
      const weeklyEntry = await LeaderboardEntry.findOne({
        type: 'weekly',
        periodKey: weeklyKey,
        telegramId
      });

      if (weeklyEntry) {
        await LeaderboardEntry.updateOne(
          { _id: weeklyEntry._id },
          { $inc: { score: 1 }, $set: { username } }
        );
      }

      const monthlyKey = getPeriodKey('monthly');
      const monthlyEntry = await LeaderboardEntry.findOne({
        type: 'monthly',
        periodKey: monthlyKey,
        telegramId
      });

      if (monthlyEntry) {
        await LeaderboardEntry.updateOne(
          { _id: monthlyEntry._id },
          { $inc: { score: 1 }, $set: { username } }
        );
      }
    }

    // Check for new achievements
    const { unlocked } = checkAchievements(user);
    const existingAchievements = await Achievement.find({ userId: user._id });
    const alreadyUnlocked = new Set(existingAchievements.map(a => a.achievementId));
    const newAchievements = [];

    for (const achievementId of unlocked) {
      if (!alreadyUnlocked.has(achievementId)) {
        await Achievement.create({ userId: user._id, achievementId });
        const achievement = ACHIEVEMENTS[achievementId.toUpperCase()];
        if (achievement) {
          newAchievements.push({
            id: achievement.id,
            title: achievement.title,
            icon: achievement.icon
          });
        }
      }
    }

    res.json({
      success: true,
      coins: user.coins,
      currentLevel: user.currentLevel,
      completedLevels: user.completedLevels,
      coinsEarned,
      newAchievements
    });
  } catch (error) {
    console.error('Game completion error:', error);
    res.status(500).json({ message: 'Server error recording game completion' });
  }
});

/**
 * @route   POST /api/user/puzzle-completion
 * @desc    Record daily puzzle completion with verification
 * @access  Private
 */
router.post('/puzzle-completion', protect, async (req, res) => {
  try {
    const { puzzleId, moves, solved } = req.body;
    const coinsEarned = getNumber(process.env.REWARD_PUZZLE_WIN, 50);

    // Validate
    if (!puzzleId || typeof solved !== 'boolean') {
      return res.status(400).json({ message: 'Invalid puzzle data' });
    }

    // Verify puzzle was actually solved
    if (!solved) {
      return res.status(400).json({ message: 'Puzzle not solved' });
    }

    // Check move count is reasonable
    if (moves < 1 || moves > 50) {
      return res.status(400).json({ message: 'Invalid move count' });
    }

    const user = await User.findById(req.user._id);
    
    // Update daily puzzle stats
    user.dailyPuzzleStats.totalPlayed += 1;
    user.dailyPuzzleStats.totalSolved += 1;
    user.dailyPuzzleStats.currentStreak += 1;
    
    // Update best streak if needed
    if (user.dailyPuzzleStats.currentStreak > user.dailyPuzzleStats.bestStreak) {
      user.dailyPuzzleStats.bestStreak = user.dailyPuzzleStats.currentStreak;
    }
    
    user.dailyPuzzleStats.lastSolvedDate = new Date();
    user.coins += coinsEarned;

    await user.save();
    if (coinsEarned) {
      await updateCoinLeaderboards(user, coinsEarned);
    }

    // Check for new achievements
    const { unlocked } = checkAchievements(user);
    const existingAchievements = await Achievement.find({ userId: user._id });
    const alreadyUnlocked = new Set(existingAchievements.map(a => a.achievementId));
    const newAchievements = [];

    for (const achievementId of unlocked) {
      if (!alreadyUnlocked.has(achievementId)) {
        await Achievement.create({ userId: user._id, achievementId });
        const achievement = ACHIEVEMENTS[achievementId.toUpperCase()];
        if (achievement) {
          newAchievements.push({
            id: achievement.id,
            title: achievement.title,
            icon: achievement.icon
          });
        }
      }
    }

    res.json({
      success: true,
      coins: user.coins,
      streak: user.dailyPuzzleStats.currentStreak,
      bestStreak: user.dailyPuzzleStats.bestStreak,
      coinsEarned,
      newAchievements
    });
  } catch (error) {
    console.error('Puzzle completion error:', error);
    res.status(500).json({ message: 'Server error recording puzzle completion' });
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
    const dailyLimit = getNumber(process.env.AD_TASK_DAILY_LIMIT, 5);
    const reward = getNumber(process.env.REWARD_AD_TASK, 10);

    const user = await User.findById(req.user._id);
    const todayKey = getUtcDateKey();
    const lastKey = user.adTaskStats?.lastResetDate
      ? getUtcDateKey(user.adTaskStats.lastResetDate)
      : null;

    if (!user.adTaskStats) {
      user.adTaskStats = { dailyCount: 0, lastResetDate: new Date() };
    }

    if (lastKey !== todayKey) {
      user.adTaskStats.dailyCount = 0;
      user.adTaskStats.lastResetDate = new Date();
    }

    if (user.adTaskStats.dailyCount >= dailyLimit) {
      return res.status(400).json({ message: 'Daily ad task limit reached' });
    }

    user.adTaskStats.dailyCount += 1;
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
 * @route   POST /api/user/progress
 * @desc    Update game progress
 * @access  Private
 */
router.post('/progress', protect, async (req, res) => {
  try {
    const { level, won, coinsEarned } = req.body;

    const user = await User.findById(req.user._id);
    
    user.totalGamesPlayed += 1;
    
    if (won) {
      user.totalWins += 1;
      user.coins += coinsEarned;
      
      // Add to completed levels if not already completed
      if (!user.completedLevels.includes(level)) {
        user.completedLevels.push(level);
      }
      
      // Update current level
      if (level >= user.currentLevel) {
        user.currentLevel = level + 1;
      }
    } else {
      user.totalLosses += 1;
      user.coins += 1; // Consolation coin
    }

    await user.save();

    // Update game stats
    let stats = await GameStats.findOne({ userId: user._id });
    
    if (!stats) {
      stats = await GameStats.create({ userId: user._id, levelStats: [] });
    }

    const levelStat = stats.levelStats.find(s => s.level === level);
    if (levelStat) {
      levelStat.attempts += 1;
      if (won) levelStat.wins += 1;
      else levelStat.losses += 1;
      levelStat.lastPlayed = new Date();
    } else {
      stats.levelStats.push({
        level,
        attempts: 1,
        wins: won ? 1 : 0,
        losses: won ? 0 : 1,
        lastPlayed: new Date()
      });
    }

    await stats.save();

    res.json({
      coins: user.coins,
      currentLevel: user.currentLevel,
      completedLevels: user.completedLevels
    });
  } catch (error) {
    console.error('Update progress error:', error);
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

export default router;
