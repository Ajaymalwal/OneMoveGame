import express from 'express';
import User from '../models/User.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import AdEvent from '../models/AdEvent.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';
import { recordEarning } from '../utils/earnings.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getParam = (req, name) => req.query?.[name] ?? req.body?.[name];

const getUtcDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

const isPlaceholderValue = (value) => {
  if (value === undefined || value === null) return true;
  const normalized = String(value).trim();
  return !normalized || /^\{.+\}$/.test(normalized);
};

const getSafeParams = (req) => {
  const secretParamName = process.env.MONETAG_POSTBACK_SECRET_PARAM || 'token';
  const params = { ...(req.query || {}), ...(req.body || {}) };
  delete params[secretParamName];
  return params;
};

const logSuspicious = async (req, user, reason, context = {}) => {
  try {
    await SuspiciousLog.create({
      telegramId: user?.telegramId ? String(user.telegramId) : null,
      reason,
      context,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
  } catch (error) {
    console.warn('Suspicious log failed:', error);
  }
};

const resolveTelegramId = (req) => {
  const paramName = process.env.MONETAG_USER_ID_PARAM || 'telegram_id';
  const candidates = [
    getParam(req, paramName),
    getParam(req, 'telegramId'),
    getParam(req, 'telegram_id'),
    getParam(req, 'user_id'),
    getParam(req, 'userId'),
    getParam(req, 'sub_id'),
    getParam(req, 'subid'),
    getParam(req, 'subId')
  ];
  return candidates.find((value) => !isPlaceholderValue(value)) || null;
};

const resolveEventName = (req) => {
  const candidates = [
    getParam(req, 'event'),
    getParam(req, 'event_type'),
    getParam(req, 'eventName'),
    getParam(req, 'type'),
    getParam(req, 'status')
  ];
  const value = candidates.find((candidate) => !isPlaceholderValue(candidate));
  return value ? String(value).trim().toLowerCase() : '';
};

const resolveRewardEventType = (req) => {
  const candidates = [
    getParam(req, 'reward_event_type'),
    getParam(req, 'value'),
    getParam(req, 'rewardValue')
  ];
  const value = candidates.find((candidate) => !isPlaceholderValue(candidate));
  return value ? String(value).trim().toLowerCase() : '';
};

const normalizePlacementValue = (value) => {
  if (isPlaceholderValue(value)) return '';
  return String(value).trim().toLowerCase();
};

const getAllowedRewardedYmidPrefixes = () => {
  const raw = process.env.MONETAG_REWARDED_YMID_PREFIXES || 'rewarded_tasks_ad_reward_,rewarded_';
  return raw
    .split(',')
    .map((value) => normalizePlacementValue(value))
    .filter(Boolean);
};

const isRewardedTaskPlacement = (req) => {
  const requestVar = normalizePlacementValue(
    getParam(req, 'requestVar') ||
    getParam(req, 'request_var') ||
    getParam(req, 'requestvar')
  );
  const ymid = normalizePlacementValue(getParam(req, 'ymid'));

  if (requestVar === 'tasks_ad_reward') return true;
  if (!ymid) return false;

  return getAllowedRewardedYmidPrefixes().some((prefix) => ymid.startsWith(prefix));
};

const logAdEvent = async (req, user, status, context = {}) => {
  try {
    await AdEvent.create({
      telegramId: user?.telegramId ? String(user.telegramId) : (context.telegramId ? String(context.telegramId) : null),
      userId: user?._id || null,
      network: 'monetag',
      eventName: context.eventName || 'unknown',
      status,
      rewardCoins: context.rewardCoins || 0,
      reportedReward: Number.isFinite(context.reportedReward) ? context.reportedReward : null,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      params: getSafeParams(req)
    });
  } catch (error) {
    console.warn('Ad event log failed:', error);
  }
};

const verifySecret = (req) => {
  const expected = process.env.MONETAG_POSTBACK_SECRET;
  if (!expected) return true;
  const paramName = process.env.MONETAG_POSTBACK_SECRET_PARAM || 'token';
  const provided = getParam(req, paramName);
  return provided === expected;
};

const handlePostback = async (req, res) => {
  if (!verifySecret(req)) {
    await logAdEvent(req, null, 'invalid_secret', {
      eventName: resolveEventName(req)
    });
    return res.status(403).json({ ok: false, reason: 'invalid_secret' });
  }

  const eventName = resolveEventName(req);
  const rewardEventType = resolveRewardEventType(req);
  const allowedEvents = (process.env.MONETAG_REWARD_EVENTS || 'impression,click')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (!eventName || !allowedEvents.includes(eventName)) {
    await logAdEvent(req, null, 'ignored_event', { eventName });
    return res.status(200).json({ ok: true, status: 'ignored_event' });
  }

  if (rewardEventType !== 'valued') {
    await logAdEvent(req, null, 'ignored_event', { eventName });
    return res.status(200).json({
      ok: true,
      status: 'ignored_event',
      reason: rewardEventType || 'missing_reward_event_type'
    });
  }

  if (!isRewardedTaskPlacement(req)) {
    await logAdEvent(req, null, 'ignored_event', {
      eventName,
      telegramId: resolveTelegramId(req)
    });
    return res.status(200).json({
      ok: true,
      status: 'ignored_event',
      reason: 'non_rewarded_task_placement'
    });
  }

  const telegramId = resolveTelegramId(req);
  if (!telegramId) {
    await logAdEvent(req, null, 'missing_user', { eventName });
    return res.status(200).json({ ok: false, reason: 'missing_user' });
  }

  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user) {
    await logAdEvent(req, null, 'user_not_found', { eventName, telegramId });
    return res.status(200).json({ ok: false, reason: 'user_not_found' });
  }

  const dailyLimit = getNumber(process.env.AD_TASK_DAILY_LIMIT, 5);
  const reward = getNumber(process.env.REWARD_AD_TASK, 10);
  const minIntervalMs = getNumber(process.env.AD_TASK_MIN_INTERVAL_MS, 15000);
  const rewardParamName = process.env.MONETAG_REWARD_PARAM || 'estimated_price';
  const reportedReward = Number.parseFloat(getParam(req, rewardParamName));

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
    await logAdEvent(req, user, 'limit_reached', {
      eventName,
      reportedReward
    });
    return res.status(200).json({ ok: true, status: 'limit_reached' });
  }

  if (user.adTaskStats.lastClaimedAt) {
    const elapsed = Date.now() - new Date(user.adTaskStats.lastClaimedAt).getTime();
    if (elapsed < minIntervalMs) {
      await logSuspicious(req, user, 'ad_postback_too_fast', { elapsed, minIntervalMs });
      await logAdEvent(req, user, 'too_fast', {
        eventName,
        reportedReward
      });
      return res.status(200).json({ ok: true, status: 'too_fast' });
    }
  }

  if (Number.isFinite(reportedReward) && reportedReward > reward * 2) {
    await logSuspicious(req, user, 'ad_reward_mismatch', {
      reportedReward,
      expectedReward: reward
    });
  }

  user.adTaskStats.dailyCount += 1;
  user.adTaskStats.lastClaimedAt = new Date();
  user.coins += reward;
  await user.save();
  if (reward) {
    await updateCoinLeaderboards(user, reward);
    await recordEarning({
      user,
      currency: 'coins',
      amount: reward,
      source: 'ad_task',
      reason: 'Rewarded ad task',
      context: {
        network: 'monetag',
        eventName,
        dailyCount: user.adTaskStats.dailyCount,
        reportedReward
      }
    });
  }
  await logAdEvent(req, user, 'rewarded', {
    eventName,
    rewardCoins: reward,
    reportedReward
  });

  return res.status(200).json({
    ok: true,
    status: 'rewarded',
    coins: user.coins,
    dailyCount: user.adTaskStats.dailyCount,
    remaining: Math.max(0, dailyLimit - user.adTaskStats.dailyCount)
  });
};

router.get('/', handlePostback);
router.post('/', handlePostback);

export default router;
