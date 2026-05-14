import express from 'express';
import mongoose from 'mongoose';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import RewardLog from '../models/RewardLog.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import DailyPuzzleAttempt from '../models/DailyPuzzleAttempt.js';
import User from '../models/User.js';
import TonPayout from '../models/TonPayout.js';
import { protect, requireAdmin, isAdminUser } from '../middleware/auth.js';
import { sendPayoutSuccessMessage } from '../services/telegramBot.js';
import { trackServerEvent } from '../utils/analytics.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';
import { sanitizeError } from '../utils/safeError.js';
import { recordEarning } from '../utils/earnings.js';
import {
  isToncenterConfigured,
  sendTonTransfer,
  getToncenterConfigError,
  validateTreasuryWallet,
  getTreasuryPrecheck
} from '../services/toncenter.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const DAILY_MIN_LEVEL = getNumber(process.env.DAILY_LEADERBOARD_MIN_LEVEL, 3);
const WEEKLY_MIN_LEVEL = getNumber(process.env.WEEKLY_LEADERBOARD_MIN_LEVEL, 5);
const MONTHLY_MIN_LEVEL = getNumber(process.env.MONTHLY_LEADERBOARD_MIN_LEVEL, 7);
const WEEKLY_ENTRY_TICKETS = getNumber(process.env.WEEKLY_ENTRY_TICKETS, 2);
const MONTHLY_ENTRY_TICKETS = getNumber(process.env.MONTHLY_ENTRY_TICKETS, 5);
const MIN_ACCOUNT_AGE_DAYS = getNumber(process.env.LEADERBOARD_MIN_ACCOUNT_AGE_DAYS, 3);
const MAX_TON_PER_USER_PER_MONTH = getNumber(
  process.env.MAX_TON_PER_USER_PER_MONTH,
  getNumber(process.env.MAX_STARS_PER_USER_PER_MONTH, 500)
);
const TON_WITHDRAW_THRESHOLD = Number(process.env.TON_WITHDRAW_THRESHOLD) || 1;
const TON_WITHDRAW_FEE = Number(process.env.TON_WITHDRAW_FEE) || 0;
const TON_PAYOUT_MODE = process.env.TON_PAYOUT_MODE || 'manual';
const TON_PAYOUT_MAX_ATTEMPTS = getNumber(process.env.TON_PAYOUT_MAX_ATTEMPTS, 5);

const DAILY_TOP10_COINS = getNumber(process.env.DAILY_REWARD_TOP10_COINS, 40);
const DAILY_TOP3_COINS = getNumber(process.env.DAILY_REWARD_TOP3_COINS, 75);
const DAILY_TOP1_COINS = getNumber(process.env.DAILY_REWARD_TOP1_COINS, 120);
const WEEKLY_RANK1_TON = getNumber(process.env.WEEKLY_RANK1_TON, 1);
const WEEKLY_RANK2_5_COINS = getNumber(process.env.WEEKLY_RANK2_5_COINS, 200);
const MONTHLY_RANK1_TON = getNumber(process.env.MONTHLY_RANK1_TON, 5);
const MONTHLY_RANK2_3_COINS = getNumber(process.env.MONTHLY_RANK2_3_COINS, 400);

const SUSPICIOUS_SOLVE_THRESHOLD = getNumber(process.env.SUSPICIOUS_SOLVE_THRESHOLD, 40);

const getUsername = (user) =>
  user.telegramUsername || user.username || user.telegramFirstName || 'Player';

const getTelegramId = (user) => (user.telegramId ? String(user.telegramId) : null);

const getAdminTelegramIds = () =>
  (process.env.TELEGRAM_ADMIN_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

const isAdminTelegramId = (telegramId) => getAdminTelegramIds().includes(String(telegramId));

const hasValidDistributeToken = (req) => {
  const expected = process.env.LEADERBOARD_DISTRIBUTE_TOKEN;
  if (!expected) return false;
  const token = req.headers['x-cron-token'] || req.query.token;
  return token === expected;
};

const requirePayoutAccess = (req, res, next) => {
  if (hasValidDistributeToken(req)) return next();
  return protect(req, res, () => requireAdmin(req, res, next));
};

const clampNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const logRouteError = (message, error, context = {}) => {
  console.error(message, {
    ...context,
    err: sanitizeError(error)
  });
};

const queueTonPayout = async ({ telegramId, walletAddress, amount, source, periodKey, session }) => {
  if (isAdminTelegramId(telegramId)) return null;

  const query = { telegramId, source, periodKey };
  const existing = session
    ? await TonPayout.findOne(query).session(session)
    : await TonPayout.findOne(query);
  if (existing) return existing;

  const fee = Math.max(0, clampNumber(TON_WITHDRAW_FEE, 0));
  const netAmount = Math.max(0, clampNumber(amount, 0) - fee);

  const payload = {
    telegramId,
    walletAddress,
    amount,
    fee,
    netAmount,
    source,
    periodKey,
    status: 'pending'
  };

  if (session) {
    const [created] = await TonPayout.create([payload], { session });
    return created;
  }

  return TonPayout.create(payload);
};

const processTonPayout = async (payout) => {
  if (!payout) return { status: 'skipped', reason: 'missing' };
  if (payout.status === 'paid') return { status: 'paid' };
  if (isAdminTelegramId(payout.telegramId)) {
    payout.status = 'failed';
    payout.lastError = 'admin_payout_blocked';
    payout.providerResponse = {
      ...(payout.providerResponse || {}),
      reason: 'admin_payout_blocked'
    };
    await payout.save();

    const adminUser = await User.findOne({ telegramId: String(payout.telegramId) });
    if (adminUser) {
      adminUser.tonPending = Math.max(0, (adminUser.tonPending || 0) - payout.amount);
      await adminUser.save();
    }

    await trackServerEvent('ton_payout_blocked_admin', {
      source: payout.source,
      periodKey: payout.periodKey,
      amount: payout.amount,
      netAmount: payout.netAmount
    }, payout.telegramId);

    return { status: 'failed', reason: payout.lastError };
  }
  if (payout.attempts >= TON_PAYOUT_MAX_ATTEMPTS) {
    return { status: 'failed', reason: 'max_attempts' };
  }

  if (payout.netAmount <= 0) {
    payout.status = 'failed';
    payout.lastError = 'net_amount_zero';
    await payout.save();
    return { status: 'failed', reason: payout.lastError };
  }

  payout.status = 'processing';
  payout.lastAttemptAt = new Date();
  payout.attempts += 1;
  await payout.save();

  if (TON_PAYOUT_MODE !== 'auto' || !isToncenterConfigured()) {
    payout.status = 'manual';
    payout.lastError = getToncenterConfigError() || 'toncenter_not_configured';
    await payout.save();
    await trackServerEvent('ton_payout_manual', {
      source: payout.source,
      periodKey: payout.periodKey,
      amount: payout.amount,
      attempts: payout.attempts
    }, payout.telegramId);
    return { status: 'manual' };
  }

  try {
    const treasuryCheck = await validateTreasuryWallet();
    if (!treasuryCheck.ok && treasuryCheck.reason === 'wallet_mismatch') {
      payout.status = 'manual';
      payout.lastError = 'treasury_wallet_mismatch';
      payout.providerResponse = treasuryCheck;
      await payout.save();
      return { status: 'manual', reason: payout.lastError };
    }

    const response = await sendTonTransfer({
      toAddress: payout.walletAddress,
      amountTon: payout.netAmount
    });

    if (response?.mode === 'manual') {
      payout.status = 'manual';
      payout.lastError = 'manual_processing_required';
      payout.providerResponse = response;
      await payout.save();

      await trackServerEvent('ton_payout_manual', {
        source: payout.source,
        periodKey: payout.periodKey,
        amount: payout.amount,
        netAmount: payout.netAmount,
        attempts: payout.attempts,
        reason: 'manual_transfer_mode'
      }, payout.telegramId);

      return { status: 'manual', reason: payout.lastError };
    }

    payout.status = 'paid';
    payout.lastError = null;
    payout.providerResponse = response;
    await payout.save();

    const user = await User.findOne({ telegramId: payout.telegramId });
    if (user) {
      user.tonPending = Math.max(0, (user.tonPending || 0) - payout.amount);
      await user.save();
    }

    await sendPayoutSuccessMessage(payout, user);

    await trackServerEvent('ton_payout_paid', {
      source: payout.source,
      periodKey: payout.periodKey,
      amount: payout.amount,
      netAmount: payout.netAmount
    }, payout.telegramId);

    return { status: 'paid' };
  } catch (error) {
    if (error.code === 'WALLET_NOT_INITIALIZED') {
      payout.status = 'manual';
      payout.lastError = `wallet_not_initialized: ${error.details}`;
      payout.providerResponse = { error: error.message, details: error.details };
      await payout.save();

      await trackServerEvent('ton_payout_manual', {
        source: payout.source,
        periodKey: payout.periodKey,
        amount: payout.amount,
        netAmount: payout.netAmount,
        attempts: payout.attempts,
        reason: 'wallet_not_initialized'
      }, payout.telegramId);

      return { status: 'manual', reason: payout.lastError };
    }

    payout.status = 'failed';
    payout.lastError = error.message;
    payout.providerResponse = { error: error.message };
    await payout.save();

    logRouteError('TON payout processing failed', error, {
      payoutId: payout._id.toString(),
      telegramId: payout.telegramId,
      walletAddress: payout.walletAddress,
      amountTon: payout.netAmount
    });

    await trackServerEvent('ton_payout_failed', {
      source: payout.source,
      periodKey: payout.periodKey,
      amount: payout.amount,
      netAmount: payout.netAmount,
      reason: error.message
    }, payout.telegramId);

    return { status: 'failed', reason: error.message };
  }
};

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

const getPreviousPeriodKey = (type) => {
  const now = new Date();
  if (type === 'daily') {
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
    return getPeriodKey('daily', yesterday);
  }
  if (type === 'weekly') {
    const lastWeek = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7));
    return getPeriodKey('weekly', lastWeek);
  }
  if (type === 'monthly') {
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    return getPeriodKey('monthly', lastMonth);
  }
  return null;
};

const getPeriodRange = (type, periodKey) => {
  if (type === 'weekly') {
    const [yearStr, weekStr] = periodKey.split('-');
    const year = Number(yearStr);
    const week = Number(weekStr);
    const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
    const dayOfWeek = simple.getUTCDay() || 7;
    const weekStart = new Date(simple);
    if (dayOfWeek <= 4) {
      weekStart.setUTCDate(simple.getUTCDate() - dayOfWeek + 1);
    } else {
      weekStart.setUTCDate(simple.getUTCDate() + (8 - dayOfWeek));
    }
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekStart.getUTCDate() + 6);
    return {
      startKey: getTodayKey(weekStart),
      endKey: getTodayKey(weekEnd)
    };
  }

  if (type === 'monthly') {
    const [yearStr, monthStr] = periodKey.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr) - 1;
    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 0));
    return {
      startKey: getTodayKey(start),
      endKey: getTodayKey(end)
    };
  }

  return {
    startKey: periodKey,
    endKey: periodKey
  };
};

const distributeRewards = async ({ type, periodKey }) => {
  if (!['daily', 'weekly', 'monthly'].includes(type)) {
    return { success: false, status: 400, message: 'Invalid leaderboard type' };
  }

  if (!periodKey) {
    return { success: false, status: 400, message: 'periodKey is required' };
  }

  const sort = { score: -1 };
  const entries = await LeaderboardEntry.find({ type, periodKey }).sort(sort);

  if (entries.length === 0) {
    return { success: true, periodKey, awarded: 0, message: 'No entries' };
  }

  let awarded = 0;

  if (type === 'daily') {
    const total = entries.length;
    const top1Count = Math.max(1, Math.ceil(total * 0.01));
    const top3Count = Math.max(top1Count, Math.ceil(total * 0.03));
    const top10Count = Math.max(top3Count, Math.ceil(total * 0.10));

    for (let i = 0; i < entries.length; i += 1) {
      const rank = i + 1;
      const entry = entries[i];
      let coins = 0;
      let tickets = 0;

      if (rank <= top1Count) {
        coins = DAILY_TOP1_COINS;
        tickets = 2;
      } else if (rank <= top3Count) {
        coins = DAILY_TOP3_COINS;
        tickets = 1;
      } else if (rank <= top10Count) {
        coins = DAILY_TOP10_COINS;
      }

      if (coins > 0) {
        const result = await grantReward({
          telegramId: entry.telegramId,
          rewardType: 'coins',
          amount: coins,
          source: 'daily',
          periodKey
        });
        if (result.granted) awarded += 1;
      }

      if (tickets > 0) {
        const result = await grantReward({
          telegramId: entry.telegramId,
          rewardType: 'ticket',
          amount: tickets,
          source: 'daily',
          periodKey
        });
        if (result.granted) awarded += 1;
      }
    }
  }

  if (type === 'weekly') {
    for (let i = 0; i < entries.length; i += 1) {
      const rank = i + 1;
      const entry = entries[i];

      if (rank === 1) {
        const alreadyAwarded = await getMonthlyTonAwarded(entry.telegramId);
        const remaining = Math.max(0, MAX_TON_PER_USER_PER_MONTH - alreadyAwarded);
        const tonToGrant = Math.min(remaining, WEEKLY_RANK1_TON);

        if (tonToGrant > 0) {
          const result = await grantReward({
            telegramId: entry.telegramId,
            rewardType: 'ton',
            amount: tonToGrant,
            source: 'weekly',
            periodKey
          });
          if (result.granted) awarded += 1;
        } else {
          await SuspiciousLog.create({
            telegramId: entry.telegramId,
            reason: 'ton_cap_reached',
            context: { periodKey, type: 'weekly' }
          });
        }
      } else if (rank >= 2 && rank <= 5) {
        const result = await grantReward({
          telegramId: entry.telegramId,
          rewardType: 'coins',
          amount: WEEKLY_RANK2_5_COINS,
          source: 'weekly',
          periodKey
        });
        if (result.granted) awarded += 1;
      }
    }
  }

  if (type === 'monthly') {
    for (let i = 0; i < entries.length; i += 1) {
      const rank = i + 1;
      const entry = entries[i];

      if (rank === 1) {
        const alreadyAwarded = await getMonthlyTonAwarded(entry.telegramId);
        const remaining = Math.max(0, MAX_TON_PER_USER_PER_MONTH - alreadyAwarded);
        const tonToGrant = Math.min(remaining, MONTHLY_RANK1_TON);

        if (tonToGrant > 0) {
          const result = await grantReward({
            telegramId: entry.telegramId,
            rewardType: 'ton',
            amount: tonToGrant,
            source: 'monthly',
            periodKey
          });
          if (result.granted) awarded += 1;
        } else {
          await SuspiciousLog.create({
            telegramId: entry.telegramId,
            reason: 'ton_cap_reached',
            context: { periodKey, type: 'monthly' }
          });
        }
      } else if (rank >= 2 && rank <= 3) {
        const result = await grantReward({
          telegramId: entry.telegramId,
          rewardType: 'coins',
          amount: MONTHLY_RANK2_3_COINS,
          source: 'monthly',
          periodKey
        });
        if (result.granted) awarded += 1;
      }
    }
  }

  return { success: true, periodKey, awarded };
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

const getAccountAgeDays = (user) => {
  if (!user.createdAt) return 0;
  const diff = Date.now() - new Date(user.createdAt).getTime();
  return Math.floor(diff / 86400000);
};

const getMonthlyTonAwarded = async (telegramId, date = new Date()) => {
  const monthStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));

  const result = await RewardLog.aggregate([
    {
      $match: {
        telegramId: String(telegramId),
        rewardType: 'ton',
        createdAt: { $gte: monthStart, $lt: nextMonth }
      }
    },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]);

  return result[0]?.total || 0;
};

const grantReward = async ({ telegramId, rewardType, amount, source, periodKey }) => {
  const session = await mongoose.startSession();
  let outcome = { granted: false, reason: 'unknown' };

  try {
    await session.withTransaction(async () => {
      const existing = await RewardLog.findOne({
        telegramId: String(telegramId),
        rewardType,
        source,
        periodKey
      }).session(session);

      if (existing) {
        outcome = { granted: false, reason: 'already_granted' };
        return;
      }

      const user = await User.findOne({ telegramId: String(telegramId) }).session(session);
      if (!user) {
        outcome = { granted: false, reason: 'user_not_found' };
        return;
      }

      if (rewardType === 'coins') {
        user.coins += amount;
      } else if (rewardType === 'ticket') {
        user.tickets += amount;
      } else if (rewardType === 'stars') {
        user.stars += amount;
      } else if (rewardType === 'ton') {
        user.tonBalance = (user.tonBalance || 0) + amount;
      }

      await user.save({ session });

      if (rewardType === 'ton') {
        const hasWallet = Boolean(user.tonWalletAddress);
        const eligible = !isAdminUser(user) && hasWallet && user.tonBalance >= TON_WITHDRAW_THRESHOLD;
        if (eligible) {
          const activePayout = await TonPayout.findOne({
            telegramId: String(telegramId),
            status: { $in: ['pending', 'processing', 'manual', 'failed'] }
          }).session(session);

          if (!activePayout) {
            const payoutAmount = user.tonBalance;
            const payout = await queueTonPayout({
              telegramId: String(telegramId),
              walletAddress: user.tonWalletAddress,
              amount: payoutAmount,
              source,
              periodKey,
              session
            });

            if (payout) {
              user.tonBalance = Math.max(0, user.tonBalance - payoutAmount);
              user.tonPending = (user.tonPending || 0) + payoutAmount;
              user.tonLastPayoutAt = new Date();
              await user.save({ session });
            }
          }
        }
      }
      if (rewardType === 'coins' && amount) {
        await updateCoinLeaderboards(user, amount);
      }
      await recordEarning({
        user,
        telegramId: String(telegramId),
        currency: rewardType,
        amount,
        source: `leaderboard_${source}`,
        reason: `${source[0].toUpperCase()}${source.slice(1)} leaderboard reward`,
        eventKey: `leaderboard:${source}:${periodKey}:${rewardType}`,
        context: { source, periodKey },
        session
      });
      await RewardLog.create([
        {
          telegramId: String(telegramId),
          rewardType,
          amount,
          source,
          periodKey
        }
      ], { session });

      outcome = { granted: true };
    });
  } finally {
    session.endSession();
  }

  return outcome;
};

const validateEntryEligibility = async (req, user, type) => {
  const telegramId = getTelegramId(user);
  if (!telegramId) {
    return { ok: false, status: 400, message: 'Telegram account required' };
  }

  const accountAgeDays = getAccountAgeDays(user);
  if (accountAgeDays < MIN_ACCOUNT_AGE_DAYS) {
    return { ok: false, status: 403, message: 'Account too new for leaderboard entry' };
  }

  if (type === 'weekly') {
    if (user.currentLevel < WEEKLY_MIN_LEVEL) {
      return { ok: false, status: 403, message: 'Weekly leaderboard locked' };
    }
    if (user.tickets < WEEKLY_ENTRY_TICKETS) {
      return { ok: false, status: 400, message: 'Not enough tickets' };
    }
  }

  if (type === 'monthly') {
    if (user.currentLevel < MONTHLY_MIN_LEVEL) {
      return { ok: false, status: 403, message: 'Monthly leaderboard locked' };
    }
    if (user.tickets < MONTHLY_ENTRY_TICKETS) {
      return { ok: false, status: 400, message: 'Not enough tickets' };
    }
  }

  return { ok: true };
};

router.get('/eligibility', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const accountAgeDays = getAccountAgeDays(user);

    res.json({
      daily: {
        eligible: user.currentLevel >= DAILY_MIN_LEVEL,
        minLevel: DAILY_MIN_LEVEL
      },
      weekly: {
        eligible: user.currentLevel >= WEEKLY_MIN_LEVEL && user.tickets >= WEEKLY_ENTRY_TICKETS && accountAgeDays >= MIN_ACCOUNT_AGE_DAYS,
        minLevel: WEEKLY_MIN_LEVEL,
        ticketsRequired: WEEKLY_ENTRY_TICKETS,
        accountAgeDaysRequired: MIN_ACCOUNT_AGE_DAYS
      },
      monthly: {
        eligible: user.currentLevel >= MONTHLY_MIN_LEVEL && user.tickets >= MONTHLY_ENTRY_TICKETS && accountAgeDays >= MIN_ACCOUNT_AGE_DAYS,
        minLevel: MONTHLY_MIN_LEVEL,
        ticketsRequired: MONTHLY_ENTRY_TICKETS,
        accountAgeDaysRequired: MIN_ACCOUNT_AGE_DAYS
      },
      balances: {
        tickets: user.tickets,
        coins: user.coins,
        stars: user.stars,
        tonBalance: user.tonBalance || 0,
        tonPending: user.tonPending || 0
      }
    });
  } catch (error) {
    logRouteError('Eligibility check error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/:type/enter', protect, async (req, res) => {
  try {
    const { type } = req.params;
    if (!['weekly', 'monthly'].includes(type)) {
      return res.status(400).json({ message: 'Invalid leaderboard type' });
    }

    const user = await User.findById(req.user._id);
    const eligibility = await validateEntryEligibility(req, user, type);
    if (!eligibility.ok) {
      return res.status(eligibility.status).json({ message: eligibility.message });
    }

    const telegramId = getTelegramId(user);
    const periodKey = getPeriodKey(type);

    const existing = await LeaderboardEntry.findOne({ type, periodKey, telegramId });
    if (existing) {
      await logSuspicious(req, user, 'duplicate_leaderboard_entry', { type, periodKey });
      return res.status(400).json({ message: 'Already entered this period' });
    }

    const score = 0;

    if (type === 'weekly') {
      user.tickets -= WEEKLY_ENTRY_TICKETS;
    } else {
      user.tickets -= MONTHLY_ENTRY_TICKETS;
    }

    await user.save();

    await LeaderboardEntry.create({
      type,
      periodKey,
      telegramId,
      username: getUsername(user),
      score
    });

    res.json({
      success: true,
      periodKey,
      score,
      tickets: user.tickets
    });
  } catch (error) {
    logRouteError('Leaderboard entry error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/payouts', requirePayoutAccess, async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const limit = getNumber(req.query.limit, 50);
    const page = getNumber(req.query.page, 1);
    const skip = (Math.max(page, 1) - 1) * limit;

    const query = status === 'all'
      ? {}
      : { status };

    const [items, total] = await Promise.all([
      TonPayout.find(query)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),
      TonPayout.countDocuments(query)
    ]);

    res.json({
      items,
      total,
      page: Math.max(page, 1),
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    logRouteError('Get payouts error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/payouts/precheck', requirePayoutAccess, async (req, res) => {
  try {
    const precheck = await getTreasuryPrecheck();
    res.json({ success: true, ...precheck });
  } catch (error) {
    logRouteError('Payout precheck error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/:type', protect, async (req, res) => {
  try {
    const { type } = req.params;
    if (!['daily', 'weekly', 'monthly'].includes(type)) {
      return res.status(400).json({ message: 'Invalid leaderboard type' });
    }

    const periodKey = req.query.periodKey || getPeriodKey(type);
    const sort = { score: -1 };

    const entries = await LeaderboardEntry.find({ type, periodKey })
      .sort(sort)
      .limit(100);

    const telegramIds = entries.map(entry => entry.telegramId);
    const telegramIdNumbers = telegramIds
      .map(id => Number(id))
      .filter(id => Number.isFinite(id));

    const users = await User.find({ telegramId: { $in: [...telegramIds, ...telegramIdNumbers] } })
      .select('_id telegramId currentLevel coins');
    const userMap = new Map(users.map(u => [String(u.telegramId), u]));

    const formatted = entries.map((entry, index) => {
      const mappedUser = userMap.get(entry.telegramId);

      return {
        rank: index + 1,
        username: entry.username,
        coins: entry.score,
        userId: mappedUser?._id,
        level: mappedUser?.currentLevel || 1,
        userCoins: mappedUser?.coins || 0
      };
    });

    const telegramId = getTelegramId(req.user);
    const userRankIndex = telegramId
      ? entries.findIndex(entry => entry.telegramId === telegramId)
      : -1;

    // Get user's global position (rank in entire leaderboard, not just top 100)
    let userGlobalPosition = null;
    if (telegramId && userRankIndex < 0) {
      const globalRank = await LeaderboardEntry.countDocuments({
        type,
        periodKey,
        score: { $gt: entries.reduce((max, e) => Math.max(max, e.score), 0) }
      }) + entries.length + 1;

      const userEntry = await LeaderboardEntry.findOne({ type, periodKey, telegramId });
      if (userEntry) {
        const globalRankActual = await LeaderboardEntry.countDocuments({
          type,
          periodKey,
          score: { $gt: userEntry.score }
        }) + 1;

        const mappedUser = userMap.get(telegramId) || await User.findOne({ telegramId }).select('_id telegramId currentLevel coins');
        userGlobalPosition = {
          rank: globalRankActual,
          username: userEntry.username,
          coins: userEntry.score,
          userId: mappedUser?._id,
          level: mappedUser?.currentLevel || 1,
          userCoins: mappedUser?.coins || 0
        };
      }
    }

    res.json({
      periodKey,
      entries: formatted,
      userRank: userRankIndex >= 0 ? formatted[userRankIndex] : null,
      userGlobalPosition
    });
  } catch (error) {
    logRouteError('Get leaderboard error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/distribute/:type', async (req, res) => {
  try {
    const { type } = req.params;
    if (!['daily', 'weekly', 'monthly'].includes(type)) {
      return res.status(400).json({ message: 'Invalid leaderboard type' });
    }

    const token = req.headers['x-cron-token'] || req.query.token;
    if (process.env.LEADERBOARD_DISTRIBUTE_TOKEN && token !== process.env.LEADERBOARD_DISTRIBUTE_TOKEN) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const periodKey = req.body?.periodKey || req.query.periodKey || getPreviousPeriodKey(type);
    const result = await distributeRewards({ type, periodKey });
    if (!result.success && result.status) {
      return res.status(result.status).json({ message: result.message });
    }
    res.json(result);
  } catch (error) {
    logRouteError('Distribute rewards error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

const queueEligibleTonPayouts = async () => {
  const adminTelegramIds = getAdminTelegramIds();
  const query = {
    tonWalletAddress: { $ne: null },
    tonBalance: { $gte: TON_WITHDRAW_THRESHOLD }
  };
  if (adminTelegramIds.length) {
    query.telegramId = { $nin: adminTelegramIds };
  }

  const eligibleUsers = await User.find(query);

  let queued = 0;

  for (const user of eligibleUsers) {
    const telegramId = String(user.telegramId);
    const activePayout = await TonPayout.findOne({
      telegramId,
      status: { $in: ['pending', 'processing', 'manual', 'failed'] }
    });

    if (activePayout) continue;

    const payoutAmount = user.tonBalance;
    if (payoutAmount <= 0) continue;

    const payout = await queueTonPayout({
      telegramId,
      walletAddress: user.tonWalletAddress,
      amount: payoutAmount,
      source: 'balance',
      periodKey: getTodayKey()
    });

    if (payout) {
      user.tonBalance = Math.max(0, user.tonBalance - payoutAmount);
      user.tonPending = (user.tonPending || 0) + payoutAmount;
      user.tonLastPayoutAt = new Date();
      await user.save();
      queued += 1;
    }
  }

  return queued;
};

const processPendingTonPayouts = async (limit) => {
  const query = {
    status: { $in: ['pending', 'failed'] },
    attempts: { $lt: TON_PAYOUT_MAX_ATTEMPTS }
  };

  const pending = await TonPayout.find(query)
    .sort({ createdAt: 1 })
    .limit(limit);

  let processed = 0;
  let paid = 0;
  let manual = 0;

  for (const payout of pending) {
    const result = await processTonPayout(payout);
    processed += 1;
    if (result.status === 'paid') paid += 1;
    if (result.status === 'manual') manual += 1;
  }

  return { processed, paid, manual };
};

let schedulerActive = false;
let schedulerInProgress = false;

export const startLeaderboardRewardScheduler = () => {
  if (schedulerActive) return;
  if (process.env.LEADERBOARD_AUTO_DISTRIBUTE === 'false') return;

  schedulerActive = true;
  let lastKeys = {
    weekly: getPeriodKey('weekly'),
    monthly: getPeriodKey('monthly')
  };

  const runDailyAtMidnightUtc = () => {
    const now = new Date();
    const nextMidnightUtc = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0, 0, 0, 0
    ));
    const delayMs = Math.max(0, nextMidnightUtc.getTime() - now.getTime());

    setTimeout(async () => {
      if (schedulerInProgress) return;
      schedulerInProgress = true;
      try {
        await distributeRewards({ type: 'daily', periodKey: getPreviousPeriodKey('daily') });
        await queueEligibleTonPayouts();
        await processPendingTonPayouts(getNumber(process.env.TON_PAYOUT_DAILY_LIMIT, 50));
      } catch (error) {
        logRouteError('Daily leaderboard auto distribute error', error);
      } finally {
        schedulerInProgress = false;
      }

      setInterval(async () => {
        if (schedulerInProgress) return;
        schedulerInProgress = true;
        try {
          await distributeRewards({ type: 'daily', periodKey: getPreviousPeriodKey('daily') });
          await queueEligibleTonPayouts();
          await processPendingTonPayouts(getNumber(process.env.TON_PAYOUT_DAILY_LIMIT, 50));
        } catch (error) {
          logRouteError('Daily leaderboard auto distribute error', error);
        } finally {
          schedulerInProgress = false;
        }
      }, 24 * 60 * 60 * 1000);
    }, delayMs);
  };

  runDailyAtMidnightUtc();

  const intervalMs = getNumber(process.env.LEADERBOARD_AUTO_DISTRIBUTE_INTERVAL_MS, 60000);

  setInterval(async () => {
    if (schedulerInProgress) return;
    schedulerInProgress = true;

    try {
      const currentWeekly = getPeriodKey('weekly');
      if (currentWeekly !== lastKeys.weekly) {
        await distributeRewards({ type: 'weekly', periodKey: getPreviousPeriodKey('weekly') });
        lastKeys.weekly = currentWeekly;
      }

      const currentMonthly = getPeriodKey('monthly');
      if (currentMonthly !== lastKeys.monthly) {
        await distributeRewards({ type: 'monthly', periodKey: getPreviousPeriodKey('monthly') });
        lastKeys.monthly = currentMonthly;
      }
    } catch (error) {
      logRouteError('Leaderboard reward scheduler error', error);
    } finally {
      schedulerInProgress = false;
    }
  }, intervalMs);
};

router.post('/payouts/process', requirePayoutAccess, async (req, res) => {
  try {
    const limit = getNumber(req.body?.limit || req.query.limit, 25);

    const result = await processPendingTonPayouts(limit);
    res.json({ success: true, ...result });
  } catch (error) {
    logRouteError('Process payouts error', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
