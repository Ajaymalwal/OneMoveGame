import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import GameStats from '../models/GameStats.js';
import GamePuzzle from '../models/GamePuzzle.js';
import DailyPuzzleAttempt from '../models/DailyPuzzleAttempt.js';
import EconomyTransaction from '../models/EconomyTransaction.js';
import StarsTopup from '../models/StarsTopup.js';
import TonPayout from '../models/TonPayout.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import Task from '../models/Task.js';
import AdEvent from '../models/AdEvent.js';
import { protect, requireAdmin } from '../middleware/auth.js';
import { sendEngagementMessages } from '../services/telegramBot.js';

const router = express.Router();

router.use(protect, requireAdmin);

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const startOfUtcDay = (date = new Date()) => {
  const copy = new Date(date);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
};

const getDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

const getRange = (daysRaw) => {
  const days = clamp(getNumber(daysRaw, 7), 1, 90);
  const todayStart = startOfUtcDay();
  const since = new Date(todayStart);
  since.setUTCDate(since.getUTCDate() - (days - 1));
  const keys = Array.from({ length: days }, (_, index) => {
    const date = new Date(since);
    date.setUTCDate(date.getUTCDate() + index);
    return getDateKey(date);
  });

  return { days, since, todayStart, keys };
};

const dateGroup = (field) => ({
  $dateToString: {
    format: '%Y-%m-%d',
    date: `$${field}`,
    timezone: 'UTC'
  }
});

const fillSeries = (keys, rows, valueKey = 'count') => {
  const byDate = new Map(rows.map((row) => [row._id, row[valueKey] || 0]));
  return keys.map((date) => ({
    date,
    value: byDate.get(date) || 0
  }));
};

const sumByStatus = (rows) =>
  rows.reduce((acc, row) => {
    acc[row._id || 'unknown'] = row.count || 0;
    return acc;
  }, {});

const compactUser = (user) => ({
  _id: user._id,
  telegramId: user.telegramId,
  telegramUsername: user.telegramUsername,
  telegramFirstName: user.telegramFirstName,
  telegramLastName: user.telegramLastName,
  coins: user.coins || 0,
  tickets: user.tickets || 0,
  stars: user.stars || 0,
  tonBalance: user.tonBalance || 0,
  tonPending: user.tonPending || 0,
  currentLevel: user.currentLevel || 1,
  completedLevelsCount: user.completedLevels?.length || 0,
  totalGamesPlayed: user.totalGamesPlayed || 0,
  totalWins: user.totalWins || 0,
  totalLosses: user.totalLosses || 0,
  adTaskStats: user.adTaskStats || null,
  hasTonWallet: Boolean(user.tonWalletAddress),
  tonWalletAddress: user.tonWalletAddress || null,
  referralCode: user.referralCode || null,
  referredBy: user.referredBy || null,
  referralStats: user.referralStats || null,
  createdAt: user.createdAt,
  lastLoginAt: user.lastLoginAt,
  lastActiveAt: user.lastActiveAt
});

/**
 * @route   GET /api/admin/overview
 * @desc    Admin analytics overview
 * @access  Private (admin only)
 */
router.get('/overview', async (req, res) => {
  try {
    const { days, since, todayStart, keys } = getRange(req.query.days);
    const now = new Date();

    const [
      userTotals,
      totalUsers,
      newUsersToday,
      newUsersInRange,
      activeToday,
      activeInRange,
      usersWithWallet,
      usersWithAnyGame,
      usersCompletedLevelOne,
      generatedPuzzlesToday,
      playedPuzzlesToday,
      dailyAttemptsToday,
      adEventsToday,
      adImpressionsToday,
      suspiciousToday,
      newUserRows,
      activeUserRows,
      gameRows,
      adEventRows,
      dailyPuzzleRows,
      economyRows,
      starsRows,
      payoutRows,
      recentUsers,
      recentSuspicious,
      topTasks,
      topLevels,
      topLeaderboards
    ] = await Promise.all([
      User.aggregate([
        {
          $group: {
            _id: null,
            coins: { $sum: { $ifNull: ['$coins', 0] } },
            tickets: { $sum: { $ifNull: ['$tickets', 0] } },
            stars: { $sum: { $ifNull: ['$stars', 0] } },
            tonBalance: { $sum: { $ifNull: ['$tonBalance', 0] } },
            tonPending: { $sum: { $ifNull: ['$tonPending', 0] } },
            games: { $sum: { $ifNull: ['$totalGamesPlayed', 0] } },
            wins: { $sum: { $ifNull: ['$totalWins', 0] } },
            losses: { $sum: { $ifNull: ['$totalLosses', 0] } },
            rewardedAdsToday: {
              $sum: {
                $cond: [
                  { $gte: ['$adTaskStats.lastResetDate', todayStart] },
                  { $ifNull: ['$adTaskStats.dailyCount', 0] },
                  0
                ]
              }
            }
          }
        }
      ]),
      User.countDocuments({}),
      User.countDocuments({ createdAt: { $gte: todayStart } }),
      User.countDocuments({ createdAt: { $gte: since } }),
      User.countDocuments({ lastActiveAt: { $gte: todayStart } }),
      User.countDocuments({ lastActiveAt: { $gte: since } }),
      User.countDocuments({ tonWalletAddress: { $exists: true, $nin: [null, ''] } }),
      User.countDocuments({ totalGamesPlayed: { $gt: 0 } }),
      User.countDocuments({ completedLevels: 1 }),
      GamePuzzle.countDocuments({ createdAt: { $gte: todayStart } }),
      GamePuzzle.countDocuments({ consumedAt: { $gte: todayStart } }),
      DailyPuzzleAttempt.countDocuments({ updatedAt: { $gte: todayStart } }),
      AdEvent.countDocuments({ createdAt: { $gte: todayStart } }),
      AdEvent.countDocuments({
        createdAt: { $gte: todayStart },
        eventName: { $in: ['impression', 'rewarded', 'show'] }
      }),
      SuspiciousLog.countDocuments({ createdAt: { $gte: todayStart } }),
      User.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: dateGroup('createdAt'), count: { $sum: 1 } } }
      ]),
      User.aggregate([
        { $match: { lastActiveAt: { $gte: since } } },
        { $group: { _id: dateGroup('lastActiveAt'), count: { $sum: 1 } } }
      ]),
      GamePuzzle.aggregate([
        { $match: { consumedAt: { $gte: since } } },
        { $group: { _id: dateGroup('consumedAt'), count: { $sum: 1 } } }
      ]),
      AdEvent.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: dateGroup('createdAt'),
            count: { $sum: 1 },
            rewarded: { $sum: { $cond: [{ $eq: ['$status', 'rewarded'] }, 1, 0] } },
            estimated: {
              $sum: {
                $toDouble: { $ifNull: ['$params.estimated_price', '0'] }
              }
            }
          }
        }
      ]),
      DailyPuzzleAttempt.aggregate([
        { $match: { updatedAt: { $gte: since } } },
        {
          $group: {
            _id: dateGroup('updatedAt'),
            attempts: { $sum: 1 },
            solved: { $sum: { $cond: ['$solved', 1, 0] } },
            coinsEarned: { $sum: { $ifNull: ['$coinsEarned', 0] } }
          }
        }
      ]),
      EconomyTransaction.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$currencyUsed',
            count: { $sum: 1 },
            amount: { $sum: { $ifNull: ['$amountCharged', 0] } }
          }
        }
      ]),
      StarsTopup.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            starsAmount: { $sum: { $ifNull: ['$starsAmount', 0] } }
          }
        }
      ]),
      TonPayout.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: { $ifNull: ['$amount', 0] } },
            netAmount: { $sum: { $ifNull: ['$netAmount', 0] } }
          }
        }
      ]),
      User.find({})
        .sort({ createdAt: -1 })
        .limit(8)
        .select('telegramId telegramUsername telegramFirstName coins tonBalance currentLevel totalGamesPlayed createdAt lastActiveAt')
        .lean(),
      SuspiciousLog.find({})
        .sort({ createdAt: -1 })
        .limit(8)
        .select('telegramId reason context createdAt')
        .lean(),
      Task.find({})
        .sort({ completionCount: -1, updatedAt: -1 })
        .limit(6)
        .select('title type reward completionCount isActive updatedAt')
        .lean(),
      GameStats.aggregate([
        { $unwind: '$levelStats' },
        {
          $group: {
            _id: '$levelStats.level',
            attempts: { $sum: { $ifNull: ['$levelStats.attempts', 0] } },
            wins: { $sum: { $ifNull: ['$levelStats.wins', 0] } },
            losses: { $sum: { $ifNull: ['$levelStats.losses', 0] } }
          }
        },
        { $sort: { attempts: -1 } },
        { $limit: 8 }
      ]),
      LeaderboardEntry.find({})
        .sort({ score: -1, updatedAt: -1 })
        .limit(8)
        .select('type periodKey telegramId username score updatedAt')
        .lean()
    ]);

    const totals = userTotals[0] || {};
    const adEventByDate = new Map(adEventRows.map((row) => [row._id, row]));
    const dailyPuzzleByDate = new Map(dailyPuzzleRows.map((row) => [row._id, row]));

    res.json({
      range: {
        days,
        since: since.toISOString(),
        until: now.toISOString()
      },
      totals: {
        users: totalUsers,
        newUsersToday,
        newUsersInRange,
        activeToday,
        activeInRange,
        usersWithWallet,
        usersWithAnyGame,
        usersCompletedLevelOne,
        generatedPuzzlesToday,
        playedPuzzlesToday,
        dailyAttemptsToday,
        adEventsToday,
        adImpressionsToday,
        suspiciousToday,
        games: totals.games || 0,
        wins: totals.wins || 0,
        losses: totals.losses || 0,
        winRate: totals.games ? Math.round((totals.wins / totals.games) * 1000) / 10 : 0,
        rewardedAdsToday: totals.rewardedAdsToday || 0,
        balances: {
          coins: totals.coins || 0,
          tickets: totals.tickets || 0,
          stars: totals.stars || 0,
          tonBalance: totals.tonBalance || 0,
          tonPending: totals.tonPending || 0
        }
      },
      series: {
        newUsers: fillSeries(keys, newUserRows),
        lastActiveUsers: fillSeries(keys, activeUserRows),
        gamesPlayed: fillSeries(keys, gameRows),
        adEvents: keys.map((date) => {
          const row = adEventByDate.get(date) || {};
          return {
            date,
            value: row.count || 0,
            rewarded: row.rewarded || 0
          };
        }),
        adEstimated: keys.map((date) => {
          const row = adEventByDate.get(date) || {};
          return {
            date,
            value: Number(row.estimated || 0)
          };
        }),
        dailyPuzzle: keys.map((date) => {
          const row = dailyPuzzleByDate.get(date) || {};
          return {
            date,
            attempts: row.attempts || 0,
            solved: row.solved || 0,
            coinsEarned: row.coinsEarned || 0
          };
        })
      },
      economy: {
        storeTransactions: economyRows,
        starsTopups: starsRows,
        starsTopupsByStatus: sumByStatus(starsRows),
        tonPayouts: payoutRows,
        tonPayoutsByStatus: sumByStatus(payoutRows)
      },
      leaderboards: topLeaderboards,
      topTasks,
      topLevels,
      recentUsers: recentUsers.map(compactUser),
      recentSuspicious
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ message: 'Failed to load admin overview' });
  }
});

/**
 * @route   GET /api/admin/users
 * @desc    Admin paginated user list
 * @access  Private (admin only)
 */
router.get('/users', async (req, res) => {
  try {
    const page = Math.max(1, getNumber(req.query.page, 1));
    const limit = clamp(getNumber(req.query.limit, 25), 1, 100);
    const search = String(req.query.search || '').trim();
    const sortKey = String(req.query.sort || 'lastActiveAt');
    const direction = String(req.query.direction || 'desc') === 'asc' ? 1 : -1;

    const allowedSorts = new Set([
      'createdAt',
      'lastActiveAt',
      'totalGamesPlayed',
      'totalWins',
      'coins',
      'tonBalance',
      'currentLevel'
    ]);
    const sortField = allowedSorts.has(sortKey) ? sortKey : 'lastActiveAt';
    const query = {};

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(safeSearch, 'i');
      query.$or = [
        { telegramId: regex },
        { telegramUsername: regex },
        { telegramFirstName: regex },
        { telegramLastName: regex },
        { referralCode: regex },
        { tonWalletAddress: regex }
      ];
    }

    const [items, total] = await Promise.all([
      User.find(query)
        .sort({ [sortField]: direction, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-password')
        .lean(),
      User.countDocuments(query)
    ]);

    res.json({
      items: items.map(compactUser),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error('Admin users error:', error);
    res.status(500).json({ message: 'Failed to load users' });
  }
});

/**
 * @route   POST /api/admin/engagement/run
 * @desc    Trigger engagement messages on-demand (admin only)
 * @access  Private (admin only)
 */
router.post('/engagement/run', async (req, res) => {
  try {
    const result = await sendEngagementMessages();
    res.json({ ok: true, result });
  } catch (error) {
    console.error('Trigger engagement error:', error);
    res.status(500).json({ ok: false, message: 'Failed to run engagement job' });
  }
});

/**
 * @route   GET /api/admin/users/:id
 * @desc    Admin single user detail
 * @access  Private (admin only)
 */
router.get('/users/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const userQuery = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id }
      : { telegramId: id };

    const user = await User.findOne(userQuery).select('-password').lean();
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [gameStats, economyTransactions, starsTopups, tonPayouts, suspiciousLogs, dailyPuzzleAttempts, adEvents] = await Promise.all([
      GameStats.findOne({ userId: user._id }).lean(),
      EconomyTransaction.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      StarsTopup.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      TonPayout.find({ telegramId: String(user.telegramId) })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      SuspiciousLog.find({ telegramId: String(user.telegramId) })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      DailyPuzzleAttempt.find({ userId: user._id })
        .sort({ date: -1 })
        .limit(20)
        .lean(),
      AdEvent.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
    ]);

    res.json({
      user: compactUser(user),
      rawUser: user,
      gameStats,
      economyTransactions,
      starsTopups,
      tonPayouts,
      suspiciousLogs,
      dailyPuzzleAttempts,
      adEvents
    });
  } catch (error) {
    console.error('Admin user detail error:', error);
    res.status(500).json({ message: 'Failed to load user detail' });
  }
});

export default router;
