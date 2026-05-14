import express from 'express';
import crypto from 'crypto';
import User from '../models/User.js';
import GameStats from '../models/GameStats.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import Task from '../models/Task.js';
import Achievement from '../models/Achievement.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import EconomyTransaction from '../models/EconomyTransaction.js';
import StarsTopup from '../models/StarsTopup.js';
import AdEvent from '../models/AdEvent.js';
import EarningLog from '../models/EarningLog.js';
import RewardLog from '../models/RewardLog.js';
import { protect, requireAdmin, requireInternalOrAdmin, isAdminUser } from '../middleware/auth.js';
import { createStarsInvoiceLink } from '../services/telegramBot.js';
import { checkAchievements, getAllAchievements, ACHIEVEMENTS } from '../utils/achievements.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';
import { recordEarning } from '../utils/earnings.js';
import { applyTaskReward, hasCompletedTask } from '../utils/taskRewards.js';
import {
  ECONOMY_ITEMS,
  applyPurchaseGrant,
  buildPurchaseCurrencySequence,
  computeItemPricing,
  getNumber,
  getUtcDateKey,
  resetDailyEconomyStats,
  roundTon
} from '../utils/economy.js';

const router = express.Router();

const DAILY_ACTIVE_ODD_DAY_TON = Number(process.env.DAILY_ACTIVE_ODD_DAY_TON || 0.01);
const DAILY_ACTIVE_EVEN_DAY_COINS = getNumber(process.env.DAILY_ACTIVE_EVEN_DAY_COINS, 50);
const FIRST_GAME_BONUS_TON = Number(process.env.FIRST_GAME_BONUS_TON || 0.02);
const REFERRAL_REFERRED_TON_MIN = Number(process.env.REFERRAL_REFERRED_TON_MIN || 0.01);
const REFERRAL_REFERRED_TON_MAX = Number(process.env.REFERRAL_REFERRED_TON_MAX || 0.04);
const ECONOMY_STARS_PER_TON = Math.max(1, getNumber(process.env.ECONOMY_STARS_PER_TON, 100));
const ECONOMY_COINS_PER_STAR = Math.max(1, getNumber(process.env.ECONOMY_COINS_PER_STAR, 130));
const ECONOMY_COINS_PER_TON = Math.max(1, getNumber(process.env.ECONOMY_COINS_PER_TON, 13000));
const DEFAULT_STARS_TOPUP_PACKAGES = [
  { id: 'stars_25', stars: 25, title: 'Stars x25', description: 'Top up 25 Telegram Stars' },
  { id: 'stars_60', stars: 60, title: 'Stars x60', description: 'Top up 60 Telegram Stars' },
  { id: 'stars_120', stars: 120, title: 'Stars x120', description: 'Top up 120 Telegram Stars' }
];
const MINIAPP_TASK_CONFIRMATION_TTL_MS = 24 * 60 * 60 * 1000;

const parseStarsTopupPackages = () => {
  const raw = process.env.TELEGRAM_STARS_TOPUP_PACKAGES;
  if (!raw) return DEFAULT_STARS_TOPUP_PACKAGES;

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_STARS_TOPUP_PACKAGES;

    const normalized = parsed
      .map((entry, index) => {
        const stars = getNumber(entry?.stars, 0);
        if (stars < 1) return null;
        const id = String(entry?.id || `stars_${stars}_${index + 1}`).trim();
        if (!id) return null;

        return {
          id,
          stars,
          title: String(entry?.title || `Stars x${stars}`).trim(),
          description: String(entry?.description || `Top up ${stars} Telegram Stars`).trim()
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.stars - b.stars);

    return normalized.length ? normalized : DEFAULT_STARS_TOPUP_PACKAGES;
  } catch {
    return DEFAULT_STARS_TOPUP_PACKAGES;
  }
};

const STARS_TOPUP_PACKAGES = parseStarsTopupPackages();

const findStarsTopupPackage = (packageId) =>
  STARS_TOPUP_PACKAGES.find((entry) => entry.id === packageId) || null;

const getReferralReferredTonReward = () => {
  const min = Math.max(0, Math.min(REFERRAL_REFERRED_TON_MIN, REFERRAL_REFERRED_TON_MAX));
  const max = Math.max(min, Math.max(REFERRAL_REFERRED_TON_MIN, REFERRAL_REFERRED_TON_MAX));
  return Math.round((Math.random() * (max - min) + min) * 100) / 100;
};

const getTodayKey = (date = new Date()) => date.toISOString().slice(0, 10);

const getDateDiffDays = (fromKey, toKey) => {
  if (!fromKey || !toKey) return null;
  const from = new Date(`${fromKey}T00:00:00.000Z`).getTime();
  const to = new Date(`${toKey}T00:00:00.000Z`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86400000);
};

const getDailyActivePreview = (user) => {
  const todayKey = getTodayKey();
  const stats = user.dailyActiveStats || {
    streakDay: 0,
    maxStreakDay: 0,
    lastClaimDate: null,
    lastWinDate: null
  };

  const claimedToday = stats.lastClaimDate === todayKey;
  const wonToday = stats.lastWinDate === todayKey;
  const lastClaimDate = stats.lastClaimDate;

  let nextDay = 1;
  if (lastClaimDate) {
    const diff = getDateDiffDays(lastClaimDate, todayKey);
    if (diff === 1) {
      nextDay = Math.max(1, (stats.streakDay || 0) + 1);
    } else if (diff === 0) {
      nextDay = Math.max(1, stats.streakDay || 1);
    } else {
      nextDay = 1;
    }
  }

  const rewardType = nextDay % 2 === 1 ? 'ton' : 'coins';
  const rewardAmount = rewardType === 'ton' ? DAILY_ACTIVE_ODD_DAY_TON : DAILY_ACTIVE_EVEN_DAY_COINS;

  return {
    todayKey,
    streakDay: stats.streakDay || 0,
    maxStreakDay: stats.maxStreakDay || 0,
    lastClaimDate: stats.lastClaimDate || null,
    lastWinDate: stats.lastWinDate || null,
    wonToday,
    claimedToday,
    nextDay,
    rewardType,
    rewardAmount,
    canClaim: wonToday && !claimedToday
  };
};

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

const normalizeChatId = (input) => {
  if (!input) return null;
  
  // If it's already a link, try to extract the identifier
  if (input.startsWith('http')) {
    // For https://t.me/+abc123 or https://t.me/joinchat/abc123 links, just return as is for now
    // Telegram API should handle these
    return input;
  }
  
  // For username format, add @ if not present
  return input.startsWith('@') ? input : `@${input}`;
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

// Check if bot is admin of the channel/group
const isBotAdminOfChat = async (chatUsername) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return false;
  }

  const chatId = normalizeChatId(chatUsername);
  if (!chatId) {
    return false;
  }

  try {
    const botResponse = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe`);
    const botData = await botResponse.json();
    if (!botData?.ok || !botData?.result?.id) {
      return false;
    }

    const botId = botData.result.id;

    const memberResponse = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, user_id: botId })
    });

    const memberData = await memberResponse.json();
    if (!memberData?.ok) {
      return false;
    }

    const botStatus = memberData?.result?.status || 'unknown';
    return ['administrator', 'creator'].includes(botStatus);
  } catch (error) {
    console.warn('Error checking bot admin status:', error);
    return false;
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

const logClientAdRewardEvent = async (req, user, status, context = {}) => {
  try {
    await AdEvent.create({
      telegramId: getTelegramId(user),
      userId: user?._id || null,
      network: 'monetag',
      eventName: 'client_rewarded_ad',
      status,
      rewardCoins: context.rewardCoins || 0,
      reportedReward: null,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      params: {
        source: context.source || 'client_claim'
      }
    });
  } catch (error) {
    console.warn('Client ad event log failed:', error);
  }
};

const getMiniAppTaskBotUrl = (taskId) => {
  const botUsernameRaw = process.env.TELEGRAM_BOT_USERNAME || process.env.BOT_USERNAME || '';
  const botUsername = botUsernameRaw.replace('@', '').trim();
  if (!botUsername) return null;
  return `https://t.me/${botUsername}?start=miniapp_task_${encodeURIComponent(taskId)}`;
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
    const user = await User.findById(req.user._id).select('-password').lean();
    res.json({
      ...user,
      isAdmin: isAdminUser(user)
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/earnings/history
 * @desc    Get user earning history
 * @access  Private
 */
router.get('/earnings/history', protect, async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, getNumber(req.query.limit, 30)));
    const user = await User.findById(req.user._id).select('_id telegramId').lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const telegramId = String(user.telegramId);
    const [earningLogs, rewardLogs] = await Promise.all([
      EarningLog.find({
        $or: [
          { userId: user._id },
          { telegramId }
        ]
      })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      RewardLog.find({ telegramId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
    ]);

    const seenEventKeys = new Set(
      earningLogs
        .map((entry) => entry.eventKey)
        .filter(Boolean)
    );

    const currentLogs = earningLogs.map((entry) => ({
      id: entry._id,
      amount: entry.amount,
      currency: entry.currency,
      reason: entry.reason,
      source: entry.source,
      time: entry.createdAt,
      context: entry.context || null
    }));

    const legacyLogs = rewardLogs
      .filter((entry) => {
        const eventKey = `leaderboard:${entry.source}:${entry.periodKey}:${entry.rewardType}`;
        return !seenEventKeys.has(eventKey);
      })
      .map((entry) => ({
        id: entry._id,
        amount: entry.amount,
        currency: entry.rewardType === 'ticket' ? 'tickets' : entry.rewardType,
        reason: `${entry.source[0].toUpperCase()}${entry.source.slice(1)} leaderboard reward`,
        source: `leaderboard_${entry.source}`,
        time: entry.createdAt,
        context: {
          periodKey: entry.periodKey
        }
      }));

    const items = [...currentLogs, ...legacyLogs]
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, limit);

    res.json({ items });
  } catch (error) {
    console.error('Get earning history error:', error);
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
 * @route   GET /api/user/purchase-quote
 * @desc    Get purchase quotes for one item or all store items
 * @access  Private
 */
router.get('/purchase-quote', protect, async (req, res) => {
  try {
    const { itemId } = req.query;
    const user = await User.findById(req.user._id);
    resetDailyEconomyStats(user);

    const buildQuote = (item) => {
      const count = getNumber(user.economyStats?.[item.counterKey], 0);
      const pricing = computeItemPricing(item, count);
      const usedToday = count;
      const remainingToday = Math.max(0, (item.limits?.perDay || 0) - usedToday);

      return {
        itemId: item.id,
        title: item.title,
        category: item.category,
        pricing,
        affordability: {
          coins: (user.coins || 0) >= pricing.coins,
          stars: (user.stars || 0) >= pricing.stars,
          ton: (user.tonBalance || 0) >= pricing.ton
        },
        balances: {
          coins: user.coins || 0,
          stars: user.stars || 0,
          tonBalance: user.tonBalance || 0
        },
        limits: {
          perDay: item.limits?.perDay || 0,
          usedToday,
          remainingToday
        }
      };
    };

    if (itemId) {
      const item = ECONOMY_ITEMS[itemId];
      if (!item) {
        return res.status(404).json({ message: 'Invalid itemId' });
      }
      return res.json(buildQuote(item));
    }

    const quotes = Object.values(ECONOMY_ITEMS)
      .filter((item) => item.category === 'store')
      .map(buildQuote);

    res.json({
      exchange: {
        starsPerTon: ECONOMY_STARS_PER_TON,
        coinsPerStar: ECONOMY_COINS_PER_STAR,
        coinsPerTon: ECONOMY_COINS_PER_TON
      },
      quotes
    });
  } catch (error) {
    console.error('Purchase quote error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/user/stars/topup/packages
 * @desc    Get available Telegram Stars top-up packages
 * @access  Private
 */
router.get('/stars/topup/packages', protect, async (req, res) => {
  res.json({
    currency: 'XTR',
    packages: STARS_TOPUP_PACKAGES
  });
});

/**
 * @route   POST /api/user/stars/topup/invoice
 * @desc    Create Telegram invoice link for Stars top-up
 * @access  Private
 */
router.post('/stars/topup/invoice', protect, async (req, res) => {
  try {
    const { packageId, context = {} } = req.body || {};
    const contextItemId = typeof context?.itemId === 'string' ? context.itemId : null;
    const user = await User.findById(req.user._id).select('_id telegramId economyStats');
    if (!user?.telegramId) {
      return res.status(400).json({ message: 'Telegram account is required for Stars purchase' });
    }

    if (contextItemId) {
      const item = ECONOMY_ITEMS[contextItemId];
      if (!item) {
        return res.status(400).json({ message: 'Invalid itemId for Stars purchase' });
      }

      resetDailyEconomyStats(user);
      const count = getNumber(user.economyStats?.[item.counterKey], 0);
      const perDayLimit = item.limits?.perDay || 0;
      if (perDayLimit > 0 && count >= perDayLimit) {
        return res.status(400).json({ message: 'Daily limit reached for this item' });
      }

      const pricing = computeItemPricing(item, count);
      const title = item.title;
      const description = `Buy ${item.title} in One Move Game`;
      const payload = `stars_purchase:${user.telegramId}:${item.id}:${Date.now()}:${crypto.randomUUID()}`;
      const invoiceLink = await createStarsInvoiceLink({
        title,
        description,
        payload,
        amountStars: pricing.stars
      });

      await StarsTopup.create({
        userId: user._id,
        telegramId: String(user.telegramId),
        packageId: item.id,
        starsAmount: pricing.stars,
        totalAmount: pricing.stars,
        currency: 'XTR',
        payload,
        invoiceLink,
        status: 'pending',
        purpose: 'purchase',
        context: {
          source: typeof context?.source === 'string' ? context.source : 'store',
          itemId: item.id,
          missingStars: null
        },
        purchase: {
          itemId: item.id,
          pricing: {
            coins: pricing.coins,
            stars: pricing.stars,
            ton: pricing.ton,
            multiplier: pricing.multiplier
          }
        }
      });

      return res.json({
        success: true,
        payload,
        package: {
          id: item.id,
          stars: pricing.stars,
          title,
          description
        },
        pricing,
        currency: 'XTR',
        invoiceLink
      });
    }

    const selectedPackage = findStarsTopupPackage(packageId);
    if (!selectedPackage) {
      return res.status(400).json({ message: 'Invalid stars package' });
    }

    const payload = `stars_topup:${user.telegramId}:${Date.now()}:${crypto.randomUUID()}`;
    const invoiceLink = await createStarsInvoiceLink({
      title: selectedPackage.title,
      description: selectedPackage.description,
      payload,
      amountStars: selectedPackage.stars
    });

    await StarsTopup.create({
      userId: user._id,
      telegramId: String(user.telegramId),
      packageId: selectedPackage.id,
      starsAmount: selectedPackage.stars,
      totalAmount: selectedPackage.stars,
      currency: 'XTR',
      payload,
      invoiceLink,
      status: 'pending',
      purpose: 'topup',
      context: {
        source: typeof context?.source === 'string' ? context.source : 'store',
        itemId: null,
        missingStars: null
      }
    });

    return res.json({
      success: true,
      payload,
      package: selectedPackage,
      currency: 'XTR',
      invoiceLink
    });
  } catch (error) {
    console.error('Create stars invoice error:', error);
    return res.status(500).json({ message: 'Failed to create stars invoice' });
  }
});

/**
 * @route   POST /api/user/purchase/stars/invoice
 * @desc    Create Telegram Stars invoice for a direct economy item purchase
 * @access  Private
 */
router.post('/purchase/stars/invoice', protect, async (req, res) => {
  try {
    const { itemId, expectedStars, context = {} } = req.body || {};
    const item = ECONOMY_ITEMS[itemId];

    if (!item) {
      return res.status(400).json({ message: 'Invalid itemId' });
    }

    const user = await User.findById(req.user._id).select('_id telegramId economyStats');
    if (!user?.telegramId) {
      return res.status(400).json({ message: 'Telegram account is required for Stars purchase' });
    }

    resetDailyEconomyStats(user);
    const count = getNumber(user.economyStats?.[item.counterKey], 0);
    const perDayLimit = item.limits?.perDay || 0;
    const activePendingPurchases = perDayLimit > 0
      ? await StarsTopup.countDocuments({
        userId: user._id,
        purpose: 'purchase',
        'context.itemId': item.id,
        status: { $in: ['pending', 'processing'] },
        createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) }
      })
      : 0;

    if (perDayLimit > 0 && count + activePendingPurchases >= perDayLimit) {
      return res.status(400).json({ message: 'Daily limit reached for this item' });
    }

    const pricing = computeItemPricing(item, count);
    const displayedStars = Number.parseInt(String(expectedStars), 10);
    if (!Number.isFinite(displayedStars) || displayedStars < 1) {
      return res.status(400).json({ message: 'Displayed Stars price is required' });
    }

    if (displayedStars !== pricing.stars) {
      return res.status(409).json({
        message: 'Stars price changed',
        itemId: item.id,
        pricing,
        expectedStars: displayedStars,
        actualStars: pricing.stars
      });
    }

    const title = item.title;
    const description = `Buy ${item.title} in One Move Game`;
    const payload = `stars_purchase:${user.telegramId}:${item.id}:${Date.now()}:${crypto.randomUUID()}`;
    const invoiceLink = await createStarsInvoiceLink({
      title,
      description,
      payload,
      amountStars: pricing.stars
    });

    await StarsTopup.create({
      userId: user._id,
      telegramId: String(user.telegramId),
      packageId: item.id,
      starsAmount: pricing.stars,
      totalAmount: pricing.stars,
      currency: 'XTR',
      payload,
      invoiceLink,
      status: 'pending',
      purpose: 'purchase',
      context: {
        source: typeof context?.source === 'string' ? context.source : 'store',
        itemId: item.id,
        missingStars: null
      },
      purchase: {
        itemId: item.id,
        pricing: {
          coins: pricing.coins,
          stars: pricing.stars,
          ton: pricing.ton,
          multiplier: pricing.multiplier
        }
      }
    });

    return res.json({
      success: true,
      payload,
      item: {
        id: item.id,
        title: item.title,
        category: item.category
      },
      package: {
        id: item.id,
        stars: pricing.stars,
        title,
        description
      },
      pricing,
      currency: 'XTR',
      invoiceLink
    });
  } catch (error) {
    console.error('Create Stars purchase invoice error:', error);
    return res.status(500).json({ message: 'Failed to create Stars purchase invoice' });
  }
});

/**
 * @route   GET /api/user/stars/topup/status
 * @desc    Check status of Telegram Stars top-up invoice
 * @access  Private
 */
router.get('/stars/topup/status', protect, async (req, res) => {
  try {
    const payload = String(req.query?.payload || '');
    if (!payload) {
      return res.status(400).json({ message: 'payload is required' });
    }

    const topup = await StarsTopup.findOne({
      payload,
      userId: req.user._id
    }).select('purpose packageId starsAmount totalAmount currency status payload paidAt createdAt updatedAt context purchase error');

    if (!topup) {
      return res.status(404).json({ message: 'Stars payment record not found' });
    }

    const user = await User.findById(req.user._id).select('coins stars tonBalance tickets activeBoost');
    return res.json({
      success: true,
      topup,
      balances: {
        coins: user?.coins || 0,
        stars: user?.stars || 0,
        tonBalance: user?.tonBalance || 0,
        tickets: user?.tickets || 0,
        activeBoost: user?.activeBoost || null
      }
    });
  } catch (error) {
    console.error('Stars top-up status error:', error);
    return res.status(500).json({ message: 'Failed to fetch stars top-up status' });
  }
});

/**
 * @route   POST /api/user/stars/payment/cancel
 * @desc    Mark a client-cancelled Telegram Stars invoice as cancelled
 * @access  Private
 */
router.post('/stars/payment/cancel', protect, async (req, res) => {
  try {
    const payload = String(req.body?.payload || '');
    if (!payload) {
      return res.status(400).json({ message: 'payload is required' });
    }

    await StarsTopup.findOneAndUpdate(
      {
        payload,
        userId: req.user._id,
        status: 'pending'
      },
      {
        $set: {
          status: 'cancelled',
          error: 'client_cancelled'
        }
      }
    );

    return res.json({ success: true });
  } catch (error) {
    console.error('Cancel Stars payment error:', error);
    return res.status(500).json({ message: 'Failed to cancel Stars payment' });
  }
});

/**
 * @route   GET /api/user/admin/stars-topups
 * @desc    Admin read-only Stars top-up audit history
 * @access  Private (admin only)
 */
router.get('/admin/stars-topups', protect, requireAdmin, async (req, res) => {
  try {
    const status = String(req.query?.status || 'all');
    const page = Math.max(1, getNumber(req.query?.page, 1));
    const limit = Math.min(100, Math.max(1, getNumber(req.query?.limit, 50)));

    const query = status === 'all'
      ? {}
      : { status };

    const [items, total] = await Promise.all([
      StarsTopup.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('telegramId purpose packageId starsAmount totalAmount currency status createdAt updatedAt paidAt payload context purchase error')
        .lean(),
      StarsTopup.countDocuments(query)
    ]);

    return res.json({
      items,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error('Admin stars top-up history error:', error);
    return res.status(500).json({ message: 'Failed to fetch stars top-up history' });
  }
});

/**
 * @route   POST /api/user/purchase
 * @desc    Purchase economy item with coins/stars/ton and fallback
 * @access  Private
 */
router.post('/purchase', protect, async (req, res) => {
  try {
    const { itemId, currency = 'coins', context = {} } = req.body || {};
    const item = ECONOMY_ITEMS[itemId];

    if (!item) {
      return res.status(400).json({ message: 'Invalid itemId' });
    }

    const user = await User.findById(req.user._id);
    resetDailyEconomyStats(user);

    const count = getNumber(user.economyStats?.[item.counterKey], 0);
    const perDayLimit = item.limits?.perDay || 0;
    if (perDayLimit > 0 && count >= perDayLimit) {
      return res.status(400).json({
        message: 'Daily limit reached for this item',
        adAlternativeAvailable: Boolean(item.pricing?.ads?.enabled)
      });
    }

    const pricing = computeItemPricing(item, count);
    const sequence = buildPurchaseCurrencySequence(currency);

    let currencyUsed = null;
    let amountCharged = 0;

    for (const candidate of sequence) {
      if (candidate === 'coins' && (user.coins || 0) >= pricing.coins) {
        user.coins = Math.max(0, (user.coins || 0) - pricing.coins);
        currencyUsed = 'coins';
        amountCharged = pricing.coins;
        break;
      }
      if (candidate === 'stars' && (user.stars || 0) >= pricing.stars) {
        user.stars = Math.max(0, (user.stars || 0) - pricing.stars);
        currencyUsed = 'stars';
        amountCharged = pricing.stars;
        break;
      }
      if (candidate === 'ton' && (user.tonBalance || 0) >= pricing.ton) {
        user.tonBalance = roundTon(Math.max(0, (user.tonBalance || 0) - pricing.ton));
        currencyUsed = 'ton';
        amountCharged = pricing.ton;
        break;
      }
    }

    if (!currencyUsed) {
      return res.status(400).json({
        message: 'Insufficient balance',
        adAlternativeAvailable: Boolean(item.pricing?.ads?.enabled)
      });
    }

    user.economyStats[item.counterKey] = count + 1;
    const granted = applyPurchaseGrant(user, item);

    await user.save();
    if (currencyUsed === 'coins' && amountCharged > 0) {
      await updateCoinLeaderboards(user, -amountCharged);
    }

    await EconomyTransaction.create({
      userId: user._id,
      itemId: item.id,
      currencyUsed,
      amountCharged,
      basePricing: {
        coins: item.pricing.coins,
        stars: item.pricing.stars,
        ton: item.pricing.ton
      },
      multiplier: pricing.multiplier,
      context: {
        source: typeof context?.source === 'string' ? context.source : 'store',
        meta: context?.meta || null
      },
      granted
    });

    res.json({
      success: true,
      itemId: item.id,
      currencyUsed,
      amountCharged,
      pricing,
      granted,
      balances: {
        coins: user.coins || 0,
        stars: user.stars || 0,
        tonBalance: user.tonBalance || 0,
        tickets: user.tickets || 0
      },
      limits: {
        perDay: perDayLimit,
        usedToday: user.economyStats[item.counterKey],
        remainingToday: Math.max(0, perDayLimit - user.economyStats[item.counterKey])
      }
    });
  } catch (error) {
    console.error('Purchase error:', error);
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
      rewardCurrency: task.rewardCurrency || 'coins',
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
 * @route   POST /api/user/miniapp-task/request-confirmation
 * @desc    Register a pending mini app task; user submits referral link and screenshot to bot for admin review
 * @access  Private
 */
router.post('/miniapp-task/request-confirmation', protect, async (req, res) => {
  try {
    const { taskId } = req.body;

    if (!taskId) {
      return res.status(400).json({ message: 'Task ID required' });
    }

    const task = await Task.findById(taskId);
    if (!task || !task.isActive || task.type !== 'miniapp') {
      return res.status(404).json({ message: 'Mini app task not found' });
    }

    const user = await User.findById(req.user._id);
    if (hasCompletedTask(user, task._id)) {
      return res.status(400).json({ message: 'Task already completed' });
    }

    user.pendingMiniAppTask = {
      taskId: task._id,
      requestedAt: new Date(),
      referralLink: null,
      reviewId: null,
      stage: 'awaiting_referral_link'
    };
    await user.save();

    res.json({
      success: true,
      taskId: task._id,
      expiresInMs: MINIAPP_TASK_CONFIRMATION_TTL_MS,
      botUrl: getMiniAppTaskBotUrl(task._id.toString()),
      message: 'Send your referral link and screenshot to the Telegram bot. An admin will approve the reward after verification.'
    });
  } catch (error) {
    console.error('Request mini app task confirmation error:', error);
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
    const alreadyCompleted = hasCompletedTask(user, taskId);

    if (alreadyCompleted) {
      return res.status(400).json({ message: 'Task already completed' });
    }

    if (task.type === 'miniapp') {
      user.pendingMiniAppTask = {
        taskId: task._id,
        requestedAt: new Date(),
        referralLink: null,
        reviewId: null,
        stage: 'awaiting_referral_link'
      };
      await user.save();

      return res.status(202).json({
        success: false,
        requiresBotConfirmation: true,
        botUrl: getMiniAppTaskBotUrl(task._id.toString()),
        message: 'Send your referral link and screenshot to the Telegram bot. An admin will approve the reward after verification.'
      });
    }

    if (['channel', 'group'].includes(task.type)) {
      const telegramId = getTelegramId(user);
      if (!telegramId) {
        return res.status(400).json({ message: 'Telegram account required' });
      }

      const chatUsername = task.type === 'channel'
        ? task.channelUsername
        : task.groupUsername;

      // Check if bot is admin of this channel/group
      const botIsAdmin = await isBotAdminOfChat(chatUsername);

      if (botIsAdmin) {
        // Bot is admin: verify membership before giving reward
        const verification = await verifyTelegramMembership(chatUsername, telegramId);
        if (!verification.ok) {
          await logSuspicious(req, user, 'task_verification_failed', {
            taskId,
            taskType: task.type,
            reason: verification.reason,
            status: verification.status,
            botIsAdmin: true
          });
          return res.status(403).json({ message: 'Please join the channel/group to claim this reward' });
        }
      } else {
        // Bot is NOT admin: log as deferred verification, reward will be given
        await logSuspicious(req, user, 'task_deferred_verification', {
          taskId,
          taskType: task.type,
          reason: 'bot_not_admin',
          botIsAdmin: false
        });
      }
    }

    const result = await applyTaskReward({
      user,
      task,
      confirmationMethod: 'app'
    });

    res.json(result);
  } catch (error) {
    console.error('Complete task error:', error);
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : 'Server error' });
  }
});

/**
 * @route   POST /api/user/ad-task/reward
 * @desc    Claim daily ad task reward (limit resets daily)
 * @access  Private
 */
router.post('/ad-task/reward', protect, async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production' && process.env.CLIENT_AD_REWARD_CLAIMS_ENABLED !== 'true') {
      return res.status(410).json({ message: 'Use Monetag valued postback in production' });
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
      await logClientAdRewardEvent(req, user, 'limit_reached');
      return res.status(400).json({ message: 'Daily ad task limit reached' });
    }

    if (user.adTaskStats.lastClaimedAt) {
      const elapsed = Date.now() - new Date(user.adTaskStats.lastClaimedAt).getTime();
      if (elapsed < minIntervalMs) {
        await logSuspicious(req, user, 'ad_reward_too_fast', { elapsed, minIntervalMs });
        await logClientAdRewardEvent(req, user, 'too_fast');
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
    await recordEarning({
      user,
      currency: 'coins',
      amount: reward,
      source: 'ad_task',
      reason: 'Rewarded ad task',
      context: {
        dailyCount: user.adTaskStats.dailyCount,
        date: todayKey
      }
    });
    await logClientAdRewardEvent(req, user, 'rewarded', {
      rewardCoins: reward
    });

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
 * @route   GET /api/user/daily-active/status
 * @desc    Get daily active reward status
 * @access  Private
 */
router.get('/daily-active/status', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const preview = getDailyActivePreview(user);
    res.json(preview);
  } catch (error) {
    console.error('Daily active status error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/daily-active/claim
 * @desc    Claim daily active reward for current day (requires a win today)
 * @access  Private
 */
router.post('/daily-active/claim', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const preview = getDailyActivePreview(user);

    if (!preview.wonToday) {
      return res.status(400).json({ message: 'Win at least one game today to claim daily active reward' });
    }

    if (preview.claimedToday) {
      return res.status(400).json({ message: 'Daily active reward already claimed today' });
    }

    if (!user.dailyActiveStats) {
      user.dailyActiveStats = {
        streakDay: 0,
        maxStreakDay: 0,
        lastClaimDate: null,
        lastWinDate: preview.todayKey
      };
    }

    user.dailyActiveStats.streakDay = preview.nextDay;
    user.dailyActiveStats.lastClaimDate = preview.todayKey;
    user.dailyActiveStats.maxStreakDay = Math.max(
      user.dailyActiveStats.maxStreakDay || 0,
      preview.nextDay
    );

    let creditedType = preview.rewardType;
    let creditedAmount = preview.rewardAmount;

    if (preview.nextDay === 1) {
      creditedType = 'ton';
      if (!user.firstGameTonBonusGrantedAt) {
        user.tonBalance = (user.tonBalance || 0) + FIRST_GAME_BONUS_TON;
        user.firstGameTonBonusGrantedAt = new Date();
        creditedAmount = FIRST_GAME_BONUS_TON;
      } else {
        creditedAmount = 0;
      }
    } else if (preview.rewardType === 'ton') {
      user.tonBalance = (user.tonBalance || 0) + DAILY_ACTIVE_ODD_DAY_TON;
      creditedAmount = DAILY_ACTIVE_ODD_DAY_TON;
    } else {
      user.coins = (user.coins || 0) + DAILY_ACTIVE_EVEN_DAY_COINS;
      creditedAmount = DAILY_ACTIVE_EVEN_DAY_COINS;
      if (creditedAmount) {
        await updateCoinLeaderboards(user, creditedAmount);
      }
    }

    await user.save();

    if (creditedAmount > 0) {
      await recordEarning({
        user,
        currency: creditedType,
        amount: creditedAmount,
        source: 'daily_active',
        reason: `Daily active day ${preview.nextDay}`,
        eventKey: `daily_active:${preview.todayKey}`,
        context: {
          day: preview.nextDay,
          date: preview.todayKey
        }
      });
    }

    res.json({
      success: true,
      day: preview.nextDay,
      rewardType: creditedType,
      rewardAmount: creditedAmount,
      coins: user.coins,
      tonBalance: user.tonBalance || 0,
      dailyActive: getDailyActivePreview(user),
      message: creditedAmount > 0
        ? `Daily active day ${preview.nextDay} claimed`
        : 'Day 1 mapped to first-game bonus already credited'
    });
  } catch (error) {
    console.error('Daily active claim error:', error);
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
      totalRewards: user.referralStats?.totalRewards || 0,
      totalTonEarned: user.referralStats?.totalTonEarned || 0,
      tonPending: user.referralStats?.tonPending || 0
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

    const referredTonReward = getReferralReferredTonReward();

    user.referredBy = referrer._id;
    user.tonBalance = (user.tonBalance || 0) + referredTonReward;
    user.tonPending = (user.tonPending || 0) + referredTonReward;

    if (!referrer.referralStats) {
      referrer.referralStats = { totalReferrals: 0, totalRewards: 0, totalTonEarned: 0, tonPending: 0 };
    }

    referrer.referralStats.totalReferrals += 1;
    referrer.referrals.push({ userId: user._id });

    await Promise.all([user.save(), referrer.save()]);

    await recordEarning({
      user,
      currency: 'ton',
      amount: referredTonReward,
      source: 'referral_signup',
      reason: 'Referral signup bonus',
      eventKey: `referral_signup:${user._id}`,
      context: {
        referrerId: referrer._id
      }
    });

    res.json({
      success: true,
      referredTonReward,
      tonBalance: user.tonBalance || 0,
      tonPending: user.tonPending || 0,
      referralReferrerTonRule: {
        first: 0.01,
        second: 0.02,
        third: 0.05,
        fourthPlusMin: 0.01,
        fourthPlusMax: 0.03
      }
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

/**
 * Calculate TON reward for referral position
 * 1st: 0.01, 2nd: 0.02, 3rd: 0.05, 4th+: random 0.01-0.03
 */
const getRefferralRewardAmount = (referralPosition) => {
  if (referralPosition === 1) return 0.01;
  if (referralPosition === 2) return 0.02;
  if (referralPosition === 3) return 0.05;
  // For 4th+: random between 0.01 and 0.03
  return Math.round((Math.random() * 0.02 + 0.01) * 100) / 100;
};

/**
 * @route   GET /api/user/referral-rewards
 * @desc    Get referral rewards status for all referrals
 * @access  Private
 */
router.get('/referral-rewards', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate('referrals.userId', 'telegramFirstName currentLevel completedLevels');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const rewards = {
      totalReferrals: user.referralStats?.totalReferrals || 0,
      totalTonEarned: user.referralStats?.totalTonEarned || 0,
      tonPending: user.referralStats?.tonPending || 0,
      referrals: []
    };

    // Process each referral
    (user.referrals || []).forEach((ref, index) => {
      const referralNum = index + 1;
      const hasCompletedFirstLevel = ref.firstLevelCompletedAt && ref.firstLevelCompletedAt !== null;
      const tonReward = ref.tonReward || 0;
      const isClaimed = ref.tonRewardClaimedAt && ref.tonRewardClaimedAt !== null;

      rewards.referrals.push({
        referralNumber: referralNum,
        userId: ref.userId?._id || null,
        name: ref.userId?.telegramFirstName || 'Unknown',
        currentLevel: ref.userId?.currentLevel || 1,
        hasCompletedFirstLevel,
        completedAt: ref.firstLevelCompletedAt,
        tonReward,
        isClaimed,
        isGiftUnlocked: referralNum > 3
      });
    });

    res.json(rewards);
  } catch (error) {
    console.error('Get referral rewards error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/user/check-referral-rewards
 * @desc    Called after referee completes first level - awards TON to referrer
 * @access  Private
 */
router.post('/check-referral-rewards', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Find who referred this user
    if (!user.referredBy) {
      return res.json({ 
        success: true, 
        referrerRewarded: false, 
        message: 'User was not referred by anyone' 
      });
    }

    const referrer = await User.findById(user.referredBy);
    if (!referrer) {
      return res.json({ 
        success: true, 
        referrerRewarded: false, 
        message: 'Referrer not found' 
      });
    }

    // Find this user's referral entry in referrer's list
    let userRefEntry = null;
    let referralPosition = 0;

    for (let i = 0; i < (referrer.referrals || []).length; i++) {
      if (referrer.referrals[i].userId.toString() === user._id.toString()) {
        userRefEntry = referrer.referrals[i];
        referralPosition = i + 1;
        break;
      }
    }

    if (!userRefEntry) {
      return res.json({ 
        success: true, 
        referrerRewarded: false, 
        message: 'Referral entry not found' 
      });
    }

    // Check if already completed and reward was given
    if (userRefEntry.firstLevelCompletedAt && userRefEntry.tonRewardClaimedAt) {
      return res.json({ 
        success: true, 
        referrerRewarded: false, 
        message: 'Reward already claimed for this referral' 
      });
    }

    // User completed first level for the first time
    const tonReward = getRefferralRewardAmount(referralPosition);

    // Update referral entry
    if (!userRefEntry.firstLevelCompletedAt) {
      userRefEntry.firstLevelCompletedAt = new Date();
    }
    if (!userRefEntry.tonRewardClaimedAt) {
      userRefEntry.tonRewardClaimedAt = new Date();
      userRefEntry.tonReward = tonReward;
    }

    // Award TON to referrer
    referrer.tonBalance = (referrer.tonBalance || 0) + tonReward;
    if (!referrer.referralStats) {
      referrer.referralStats = { totalReferrals: 0, totalRewards: 0, totalTonEarned: 0, tonPending: 0 };
    }
    referrer.referralStats.totalTonEarned = (referrer.referralStats.totalTonEarned || 0) + tonReward;
    referrer.referralStats.tonPending = (referrer.referralStats.tonPending || 0) + tonReward;

    await referrer.save();

    await recordEarning({
      user: referrer,
      currency: 'ton',
      amount: tonReward,
      source: 'referral_level_complete',
      reason: `Referral reward #${referralPosition}`,
      eventKey: `referral_level_complete:${user._id}`,
      context: {
        referredUserId: user._id,
        referralPosition
      }
    });

    res.json({
      success: true,
      referrerRewarded: true,
      referrerName: referrer.telegramFirstName || 'Friend',
      referralPosition,
      tonReward,
      message: `${referrer.telegramFirstName || 'Reference friend'} earned +${tonReward} TON!`
    });
  } catch (error) {
    console.error('Check referral rewards error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
