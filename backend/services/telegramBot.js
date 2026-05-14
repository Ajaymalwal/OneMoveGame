import TelegramBot from 'node-telegram-bot-api';
import crypto from 'crypto';
import User from '../models/User.js';
import Task from '../models/Task.js';
import TonPayout from '../models/TonPayout.js';
import StarsTopup from '../models/StarsTopup.js';
import EconomyTransaction from '../models/EconomyTransaction.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import MiniAppTaskReview from '../models/MiniAppTaskReview.js';
import pino from 'pino';
import {
  isToncenterConfigured,
  sendTonTransfer,
  getToncenterConfigError,
  validateTreasuryWallet,
  getTreasuryPrecheck
} from './toncenter.js';
import { sanitizeError } from '../utils/safeError.js';
import {
  ECONOMY_ITEMS,
  applyPurchaseGrant,
  getNumber,
  resetDailyEconomyStats
} from '../utils/economy.js';
import { applyTaskReward, hasCompletedTask } from '../utils/taskRewards.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'telegram-bot' }
});

let bot = null;
const lastAlertAt = new Map();
let dailyBroadcastTimer = null;
let dailyBroadcastSchedulerStarted = false;
let engagementMessageTimer = null;
let engagementMessageSchedulerStarted = false;
const BOT_TASK_TYPES = new Set(['channel', 'group', 'miniapp', 'video', 'custom']);
const MINIAPP_TASK_CONFIRMATION_TTL_MS = 24 * 60 * 60 * 1000;
const MINIAPP_REVIEW_CALLBACK_PREFIX = 'miniapp_review';

const getTonPayoutMode = () => process.env.TON_PAYOUT_MODE || 'manual';
const getTonPayoutMaxAttempts = () => {
  const value = Number.parseInt(process.env.TON_PAYOUT_MAX_ATTEMPTS || '5', 10);
  return Number.isFinite(value) ? value : 5;
};
const getExistingUserWinBonusTon = () => {
  const value = Number(process.env.EXISTING_USER_WIN_BONUS_TON || 0.05);
  return Number.isFinite(value) ? Math.max(0, value) : 0.05;
};
const getExistingUserWinBonusWindowHours = () => {
  const value = Number.parseInt(process.env.EXISTING_USER_WIN_BONUS_WINDOW_HOURS || '24', 10);
  return Number.isFinite(value) ? Math.max(1, value) : 24;
};

const getBooleanEnv = (value, fallback = false) => {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const getBroadcastTimeZone = () => process.env.TELEGRAM_BROADCAST_TIMEZONE || 'Asia/Kolkata';

const getBroadcastHour = () => {
  const value = Number.parseInt(process.env.TELEGRAM_BROADCAST_HOUR || '8', 10);
  if (!Number.isFinite(value)) return 8;
  return Math.min(23, Math.max(0, value));
};

const getBroadcastMinute = () => {
  const value = Number.parseInt(process.env.TELEGRAM_BROADCAST_MINUTE || '0', 10);
  if (!Number.isFinite(value)) return 0;
  return Math.min(59, Math.max(0, value));
};

const getEngagementMessageHour = () => {
  const fallback = Math.min(23, getBroadcastHour() + 1);
  const value = Number.parseInt(process.env.TELEGRAM_ENGAGEMENT_MESSAGE_HOUR || String(fallback), 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(23, Math.max(0, value));
};

const getEngagementMessageMinute = () => {
  const value = Number.parseInt(process.env.TELEGRAM_ENGAGEMENT_MESSAGE_MINUTE || '30', 10);
  if (!Number.isFinite(value)) return 30;
  return Math.min(59, Math.max(0, value));
};

const getEngagementBatchLimit = () => {
  const value = Number.parseInt(process.env.TELEGRAM_ENGAGEMENT_BATCH_LIMIT || '200', 10);
  return Number.isFinite(value) ? Math.min(1000, Math.max(1, value)) : 200;
};

const getEngagementSendDelayMs = () => {
  const value = Number.parseInt(process.env.TELEGRAM_ENGAGEMENT_SEND_DELAY_MS || '75', 10);
  return Number.isFinite(value) ? Math.min(1000, Math.max(0, value)) : 75;
};

const getCooldownDate = (hours) => new Date(Date.now() - Math.max(1, hours) * 60 * 60 * 1000);

const getEngagementCooldownHours = (envName, fallbackHours) => {
  const value = Number.parseInt(process.env[envName] || String(fallbackHours), 10);
  return Number.isFinite(value) ? Math.max(1, value) : fallbackHours;
};

const getInactiveReminderDays = () => {
  const value = Number.parseInt(process.env.TELEGRAM_INACTIVE_REMINDER_DAYS || '3', 10);
  return Number.isFinite(value) ? Math.max(1, value) : 3;
};

const getTimePartsInZone = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const parts = formatter.formatToParts(date);
  const value = (type) => Number(parts.find((p) => p.type === type)?.value || 0);

  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second')
  };
};

const getZoneOffsetMinutes = (date, timeZone) => {
  const zoned = getTimePartsInZone(date, timeZone);
  const zonedAsUtcMs = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second
  );

  return Math.round((zonedAsUtcMs - date.getTime()) / 60000);
};

const zonedDateTimeToUtc = ({ year, month, day, hour, minute }, timeZone) => {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const offsetMinutes = getZoneOffsetMinutes(utcGuess, timeZone);
  return new Date(utcGuess.getTime() - offsetMinutes * 60000);
};

const getWebhookPath = () => process.env.TELEGRAM_WEBHOOK_PATH || '/api/telegram/webhook';
const getWebhookUrl = () => {
  const baseUrl = process.env.TELEGRAM_WEBHOOK_URL;
  if (!baseUrl) return null;
  return `${baseUrl}${getWebhookPath()}`;
};

const getAlertThrottleMs = () => {
  const value = Number.parseInt(process.env.ALERT_THROTTLE_MS, 10);
  return Number.isFinite(value) ? value : 5 * 60 * 1000;
};

const shouldSendAlert = (key) => {
  const now = Date.now();
  const last = lastAlertAt.get(key) || 0;
  if (now - last < getAlertThrottleMs()) return false;
  lastAlertAt.set(key, now);
  return true;
};

const toFiniteNumber = (value, fallback = null) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const isTreasuryInsufficientError = (error) => {
  const text = [
    error?.message,
    error?.response?.statusText,
    error?.response?.data?.error,
    error?.response?.data?.description
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return text.includes('not enough') || text.includes('insufficient') || text.includes('low balance');
};

const broadcastToUsers = async (message) => {
  const users = await User.find({
    telegramChatId: { $exists: true, $ne: null }
  }).select('telegramChatId');

  let sent = 0;
  let failed = 0;

  for (const user of users) {
    try {
      await bot.sendMessage(user.telegramChatId, message);
      sent++;
      await new Promise(resolve => setTimeout(resolve, 50));
    } catch (error) {
      failed++;
      logger.warn({
        telegramChatId: user.telegramChatId,
        err: error.message
      }, 'Failed to send broadcast message to user');

      if (error.response?.statusCode === 403) {
        user.telegramChatId = null;
        await user.save();
      }
    }
  }

  return { sent, failed, totalUsers: users.length };
};

/**
 * Check if user is admin
 */
const isAdmin = (telegramId) => {
  const adminIds = (process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(id => id.trim());
  return adminIds.includes(String(telegramId));
};

const extractTransactionHash = (providerResponse = {}) => (
  providerResponse.transactionHash ||
  providerResponse.txHash ||
  providerResponse.hash ||
  providerResponse.transaction?.hash ||
  providerResponse.result?.hash ||
  null
);

const buildPayoutHash = (payout) => {
  const providerResponse = payout?.providerResponse || {};
  return crypto
    .createHash('sha256')
    .update([
      payout?._id?.toString?.() || '',
      payout?.telegramId || '',
      payout?.walletAddress || '',
      payout?.netAmount ?? payout?.amount ?? '',
      providerResponse.confirmedSeqno ?? providerResponse.seqno ?? '',
      providerResponse.amountNano || ''
    ].join('|'))
    .digest('hex');
};

const getPublicGameUrl = () =>
  process.env.PUBLIC_APP_URL ||
  process.env.TELEGRAM_MINI_APP_URL ||
  process.env.FRONTEND_URL ||
  '';

const normalizeMiniAppReferralLink = (input) => String(input || '').trim();

const getMiniAppReferralLinkPattern = () => {
  const pattern = process.env.MINIAPP_REFERRAL_LINK_PATTERN;
  if (!pattern) return null;

  try {
    return new RegExp(pattern, 'i');
  } catch (error) {
    logger.warn({ err: sanitizeError(error), pattern }, 'Invalid MINIAPP_REFERRAL_LINK_PATTERN');
    return null;
  }
};

const isValidMiniAppReferralLink = (link) => {
  if (!/^https?:\/\/\S+$/i.test(link)) return false;

  const configuredPattern = getMiniAppReferralLinkPattern();
  if (configuredPattern) return configuredPattern.test(link);

  return /^https:\/\/t\.me\/[A-Za-z0-9_]+bot\?(?:start|startapp)=ref_[A-Za-z0-9_-]+$/i.test(link);
};

const isPendingMiniAppTaskExpired = (pendingTask) => {
  if (!pendingTask?.requestedAt) return true;
  return Date.now() - new Date(pendingTask.requestedAt).getTime() > MINIAPP_TASK_CONFIRMATION_TTL_MS;
};

const formatTaskReward = (task) => {
  const currency = task.rewardCurrency || 'coins';
  if (currency === 'ton') return `${task.reward} TON`;
  if (currency === 'tickets') return `${task.reward} tickets`;
  return `${task.reward} coins`;
};

const getAdminTargets = () => {
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  const adminIds = (process.env.TELEGRAM_ADMIN_IDS || '')
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);

  return adminChatId ? [adminChatId] : adminIds;
};

export const sendPayoutSuccessMessage = async (payout, userInput = null) => {
  if (!bot) {
    logger.warn({ payoutId: payout?._id?.toString?.() }, 'Payout success message skipped: bot not initialized');
    return { sent: false, reason: 'bot_not_initialized' };
  }

  if (!payout || payout.userNotifiedAt) {
    return { sent: false, reason: payout ? 'already_notified' : 'missing_payout' };
  }

  try {
    const user = userInput || await User.findOne({ telegramId: String(payout.telegramId) })
      .select('telegramId telegramChatId telegramFirstName')
      .lean();
    const chatId = user?.telegramChatId || user?.telegramId || payout.telegramId;
    if (!chatId) {
      payout.notificationError = 'missing_chat_id';
      await payout.save();
      return { sent: false, reason: 'missing_chat_id' };
    }

    const providerResponse = payout.providerResponse || {};
    const amount = payout.netAmount ?? payout.amount;
    const payoutHash = buildPayoutHash(payout);
    const txHash = extractTransactionHash(providerResponse);
    const gameUrl = getPublicGameUrl();
    const shareText = [
      `I just received ${amount} TON from One Move Game.`,
      'One puzzle. One perfect move. Real rewards.',
      gameUrl
    ].filter(Boolean).join(' ');
    const shareUrl = `https://t.me/share/url?text=${encodeURIComponent(shareText)}`;

    const message =
      `✅ Your TON payout is complete!\n\n` +
      `Amount sent: ${amount} TON\n` +
      `Wallet: ${payout.walletAddress}\n` +
      `Source: ${payout.source} (${payout.periodKey})\n` +
      `Payout ID: ${payout._id}\n` +
      `Payout hash: ${payoutHash}\n` +
      `Transaction hash: ${txHash || 'Not returned by provider yet'}\n` +
      `Network: ${providerResponse.network || process.env.TON_NETWORK || 'mainnet'}\n` +
      `Seqno: ${providerResponse.confirmedSeqno ?? providerResponse.seqno ?? 'n/a'}\n\n` +
      `Share this win and invite friends to play One Move Game.`;

    const inlineKeyboard = [
      [{ text: 'Share my payout', url: shareUrl }]
    ];
    if (gameUrl) {
      inlineKeyboard.push([{ text: 'Open One Move Game', url: gameUrl }]);
    }

    await bot.sendMessage(chatId, message, {
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: inlineKeyboard }
    });

    payout.userNotifiedAt = new Date();
    payout.notificationError = null;
    await payout.save();

    return { sent: true };
  } catch (error) {
    logger.warn({
      err: sanitizeError(error),
      payoutId: payout?._id?.toString?.(),
      telegramId: payout?.telegramId
    }, 'Failed to send payout success message');

    if (payout) {
      payout.notificationError = error.message;
      await payout.save().catch(() => {});
    }

    return { sent: false, reason: error.message };
  }
};

const parseKeyValueArgs = (input) => {
  const text = String(input || '').trim();
  const pairs = {};
  const pattern = /([a-zA-Z][a-zA-Z0-9_]*)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let match;
  let matchedLength = 0;

  while ((match = pattern.exec(text)) !== null) {
    const [, key, doubleQuoted, singleQuoted, raw] = match;
    pairs[key] = doubleQuoted ?? singleQuoted ?? raw ?? '';
    matchedLength += match[0].length;
  }

  const unmatched = text.replace(pattern, '').trim();

  return {
    pairs,
    hasPairs: matchedLength > 0,
    hasUnmatchedText: unmatched.length > 0
  };
};

const parseBooleanFlag = (value) => {
  if (value === undefined) return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n', 'off'].includes(normalized)) return false;
  return null;
};

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || '').trim());

const getTaskCreateUsage = () =>
  `Usage (/taskcreate or /addtask):\n` +
  `/taskcreate title="Join our channel" type=channel reward=50 channel=one_move_game description="Follow for updates" order=1\n\n` +
  `Aliases:\n` +
  `channel -> channelUsername\n` +
  `group -> groupUsername\n` +
  `miniapp -> miniappUrl\n` +
  `video -> videoUrl\n` +
  `active -> isActive\n\n` +
  `Examples:\n` +
  `/taskcreate title="Join Telegram" type=channel reward=50 channel=one_move_game\n` +
  `/taskcreate title="Open partner app" type=miniapp reward=40 miniapp=https://example.com/app\n` +
  `/taskcreate title="Watch trailer" type=video reward=25 video=https://youtu.be/example\n` +
  `/taskcreate title="Manual reward" type=custom reward=15 description="Special event bonus"\n\n` +
  `Allowed types: channel, group, miniapp, video, custom`;

const getTaskManageUsage = () =>
  `Usage (/taskmanage or /taskadmin):\n` +
  `/taskmanage list [active|inactive|all] [limit]\n` +
  `/taskmanage edit <taskId> key=value ...\n` +
  `/taskmanage disable <taskId>\n` +
  `/taskmanage enable <taskId>\n\n` +
  `Examples:\n` +
  `/taskmanage list all 20\n` +
  `/taskmanage edit 6800abc123 title="New title" reward=75 order=2\n` +
  `/taskmanage edit 6800abc123 type=channel channel=one_move_game\n` +
  `/taskmanage disable 6800abc123\n` +
  `/taskmanage enable 6800abc123`;

const buildTaskFromCommandArgs = (args) => {
  const title = String(args.title || '').trim();
  const description = args.description !== undefined ? String(args.description).trim() : undefined;
  const type = String(args.type || '').trim().toLowerCase();
  const reward = Number(args.reward);
  const order = args.order !== undefined ? Number(args.order) : 0;
  const isActiveInput = args.isActive ?? args.active;
  const isActive = parseBooleanFlag(isActiveInput);
  const channelUsername = String(args.channelUsername || args.channel || '').trim();
  const groupUsername = String(args.groupUsername || args.group || '').trim();
  const miniappUrl = String(args.miniappUrl || args.miniapp || '').trim();
  const videoUrl = String(args.videoUrl || args.video || '').trim();

  if (!title) {
    return { ok: false, message: 'Missing required field: title' };
  }

  if (!BOT_TASK_TYPES.has(type)) {
    return {
      ok: false,
      message: `Invalid type: ${type || 'missing'}. Allowed: channel, group, miniapp, video, custom`
    };
  }

  if (!Number.isFinite(reward) || reward <= 0) {
    return { ok: false, message: 'Reward must be a number greater than 0' };
  }

  if (!Number.isFinite(order)) {
    return { ok: false, message: 'Order must be a valid number' };
  }

  if (isActiveInput !== undefined && isActive === null) {
    return { ok: false, message: 'active/isActive must be true or false' };
  }

  if (type === 'channel' && !channelUsername) {
    return { ok: false, message: 'channel tasks require channel=<telegram_username>' };
  }

  if (type === 'group' && !groupUsername) {
    return { ok: false, message: 'group tasks require group=<telegram_username>' };
  }

  if (type === 'miniapp' && !miniappUrl) {
    return { ok: false, message: 'miniapp tasks require miniapp=<https_url>' };
  }

  if (type === 'video' && !videoUrl) {
    return { ok: false, message: 'video tasks require video=<https_url>' };
  }

  if (miniappUrl && !isHttpUrl(miniappUrl)) {
    return { ok: false, message: 'miniapp URL must start with http:// or https://' };
  }

  if (videoUrl && !isHttpUrl(videoUrl)) {
    return { ok: false, message: 'video URL must start with http:// or https://' };
  }

  return {
    ok: true,
    taskData: {
      title,
      description,
      type,
      reward,
      order,
      channelUsername: channelUsername || undefined,
      groupUsername: groupUsername || undefined,
      miniappUrl: miniappUrl || undefined,
      videoUrl: videoUrl || undefined,
      isActive: isActive ?? true
    }
  };
};

const buildTaskPatchFromCommandArgs = (args, existingTask) => {
  const providedKeys = new Set(Object.keys(args || {}));
  if (providedKeys.size === 0) {
    return { ok: false, message: 'No fields provided to update' };
  }

  const nextTitle = providedKeys.has('title')
    ? String(args.title || '').trim()
    : existingTask.title;
  const nextDescription = providedKeys.has('description')
    ? String(args.description ?? '').trim()
    : existingTask.description;
  const nextType = providedKeys.has('type')
    ? String(args.type || '').trim().toLowerCase()
    : existingTask.type;
  const nextReward = providedKeys.has('reward')
    ? Number(args.reward)
    : existingTask.reward;
  const nextOrder = providedKeys.has('order')
    ? Number(args.order)
    : existingTask.order;
  const isActiveInput = providedKeys.has('isActive') ? args.isActive : (providedKeys.has('active') ? args.active : undefined);
  const nextIsActive = isActiveInput !== undefined
    ? parseBooleanFlag(isActiveInput)
    : existingTask.isActive;
  const nextChannelUsername = providedKeys.has('channelUsername') || providedKeys.has('channel')
    ? String(args.channelUsername ?? args.channel ?? '').trim()
    : (existingTask.channelUsername || '');
  const nextGroupUsername = providedKeys.has('groupUsername') || providedKeys.has('group')
    ? String(args.groupUsername ?? args.group ?? '').trim()
    : (existingTask.groupUsername || '');
  const nextMiniappUrl = providedKeys.has('miniappUrl') || providedKeys.has('miniapp')
    ? String(args.miniappUrl ?? args.miniapp ?? '').trim()
    : (existingTask.miniappUrl || '');
  const nextVideoUrl = providedKeys.has('videoUrl') || providedKeys.has('video')
    ? String(args.videoUrl ?? args.video ?? '').trim()
    : (existingTask.videoUrl || '');

  if (!nextTitle) {
    return { ok: false, message: 'Title cannot be empty' };
  }

  if (!BOT_TASK_TYPES.has(nextType)) {
    return {
      ok: false,
      message: `Invalid type: ${nextType || 'missing'}. Allowed: channel, group, miniapp, video, custom`
    };
  }

  if (!Number.isFinite(nextReward) || nextReward <= 0) {
    return { ok: false, message: 'Reward must be a number greater than 0' };
  }

  if (!Number.isFinite(nextOrder)) {
    return { ok: false, message: 'Order must be a valid number' };
  }

  if (nextIsActive === null) {
    return { ok: false, message: 'active/isActive must be true or false' };
  }

  if (nextType === 'channel' && !nextChannelUsername) {
    return { ok: false, message: 'channel tasks require channel=<telegram_username>' };
  }

  if (nextType === 'group' && !nextGroupUsername) {
    return { ok: false, message: 'group tasks require group=<telegram_username>' };
  }

  if (nextType === 'miniapp' && !nextMiniappUrl) {
    return { ok: false, message: 'miniapp tasks require miniapp=<https_url>' };
  }

  if (nextType === 'video' && !nextVideoUrl) {
    return { ok: false, message: 'video tasks require video=<https_url>' };
  }

  if (nextMiniappUrl && !isHttpUrl(nextMiniappUrl)) {
    return { ok: false, message: 'miniapp URL must start with http:// or https://' };
  }

  if (nextVideoUrl && !isHttpUrl(nextVideoUrl)) {
    return { ok: false, message: 'video URL must start with http:// or https://' };
  }

  const taskData = {
    title: nextTitle,
    description: nextDescription,
    type: nextType,
    reward: nextReward,
    order: nextOrder,
    isActive: nextIsActive,
    channelUsername: nextType === 'channel' ? nextChannelUsername : undefined,
    groupUsername: nextType === 'group' ? nextGroupUsername : undefined,
    miniappUrl: nextType === 'miniapp' ? nextMiniappUrl : undefined,
    videoUrl: nextType === 'video' ? nextVideoUrl : undefined
  };

  return { ok: true, taskData };
};

const formatTaskSummary = (task, index) => {
  const status = task.isActive ? 'ACTIVE' : 'INACTIVE';
  const target =
    task.channelUsername ? ` @${task.channelUsername}` :
    task.groupUsername ? ` @${task.groupUsername}` :
    task.miniappUrl ? ` ${task.miniappUrl}` :
    task.videoUrl ? ` ${task.videoUrl}` :
    '';

  return (
    `${index + 1}. ${task.title}\n` +
    `ID: ${task._id}\n` +
    `Status: ${status} | Type: ${task.type} | Reward: ${task.reward} | Order: ${task.order}` +
    `${target}\n`
  );
};

const setPendingMiniAppTask = async ({ chatId, telegramId, taskId }) => {
  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user) {
    await bot.sendMessage(chatId, 'Open One Move Game once before confirming a mini app task.');
    return { ok: false };
  }

  if (user.telegramChatId !== String(chatId)) {
    user.telegramChatId = String(chatId);
  }

  if (!/^[a-fA-F0-9]{24}$/.test(String(taskId || ''))) {
    await bot.sendMessage(chatId, 'Mini app task not found or no longer active.');
    return { ok: false };
  }

  const task = await Task.findById(taskId);
  if (!task || !task.isActive || task.type !== 'miniapp') {
    await bot.sendMessage(chatId, 'Mini app task not found or no longer active.');
    return { ok: false };
  }

  if (hasCompletedTask(user, task._id)) {
    await bot.sendMessage(chatId, `You already claimed "${task.title}".`);
    return { ok: false };
  }

  user.pendingMiniAppTask = {
    taskId: task._id,
    requestedAt: new Date(),
    referralLink: null,
    reviewId: null,
    stage: 'awaiting_referral_link'
  };
  await user.save();

  await bot.sendMessage(
    chatId,
    `Mini app task ready for confirmation:\n\n` +
    `${task.title}\n` +
    `Reward: ${formatTaskReward(task)}\n\n` +
    `Send your referral link from that mini app here first. After that, send a screenshot of the app. An admin will verify it and approve the reward.`
  );

  return { ok: true };
};

const collectMiniAppReferralLink = async ({ chatId, telegramId, referralLink }) => {
  const link = normalizeMiniAppReferralLink(referralLink);
  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user?.pendingMiniAppTask?.taskId) {
    return { handled: false };
  }

  if (user.telegramChatId !== String(chatId)) {
    user.telegramChatId = String(chatId);
  }

  if (!isValidMiniAppReferralLink(link)) {
    await bot.sendMessage(chatId, 'That does not match the expected referral link format. Please send the full referral link from the mini app.');
    return { handled: true };
  }

  if (isPendingMiniAppTaskExpired(user.pendingMiniAppTask)) {
    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();
    await bot.sendMessage(chatId, 'That mini app task confirmation expired. Open the task again from the game and send the referral link here.');
    return { handled: true };
  }

  const task = await Task.findById(user.pendingMiniAppTask.taskId);
  if (!task || !task.isActive || task.type !== 'miniapp') {
    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();
    await bot.sendMessage(chatId, 'Mini app task not found or no longer active.');
    return { handled: true };
  }

  if (hasCompletedTask(user, task._id)) {
    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();
    await bot.sendMessage(chatId, `You already claimed "${task.title}".`);
    return { handled: true };
  }

  const review = await MiniAppTaskReview.findOneAndUpdate(
    {
      userId: user._id,
      taskId: task._id,
      status: { $in: ['awaiting_screenshot', 'pending_admin'] }
    },
    {
      $set: {
        telegramId: String(telegramId),
        referralLink: link,
        status: 'awaiting_screenshot'
      },
      $setOnInsert: {
        userId: user._id,
        taskId: task._id
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  user.pendingMiniAppTask = {
    taskId: task._id,
    requestedAt: user.pendingMiniAppTask.requestedAt || new Date(),
    referralLink: link,
    reviewId: review._id,
    stage: 'awaiting_screenshot'
  };
  await user.save();

  await bot.sendMessage(
    chatId,
    `Referral link received for "${task.title}".\n\n` +
    `Now send a screenshot from the mini app. The screenshot will go to admin for verification.`
  );

  return { handled: true };
};

const submitMiniAppScreenshotForReview = async ({ chatId, telegramId, photo }) => {
  const user = await User.findOne({ telegramId: String(telegramId) });
  if (!user?.pendingMiniAppTask?.taskId) {
    return { handled: false };
  }

  if (!user.pendingMiniAppTask.referralLink) {
    await bot.sendMessage(chatId, 'Please send the referral link first, then send the screenshot.');
    return { handled: true };
  }

  if (isPendingMiniAppTaskExpired(user.pendingMiniAppTask)) {
    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();
    await bot.sendMessage(chatId, 'That mini app task confirmation expired. Open the task again from the game.');
    return { handled: true };
  }

  const task = await Task.findById(user.pendingMiniAppTask.taskId);
  if (!task || !task.isActive || task.type !== 'miniapp') {
    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();
    await bot.sendMessage(chatId, 'Mini app task not found or no longer active.');
    return { handled: true };
  }

  const adminTargets = getAdminTargets();
  if (!adminTargets.length) {
    await bot.sendMessage(chatId, 'Admin review is not configured yet. Please try again later.');
    return { handled: true };
  }

  const screenshot = Array.isArray(photo) ? photo[photo.length - 1] : null;
  if (!screenshot?.file_id) {
    await bot.sendMessage(chatId, 'Please send a screenshot image, not a file.');
    return { handled: true };
  }

  const review = await MiniAppTaskReview.findOneAndUpdate(
    {
      _id: user.pendingMiniAppTask.reviewId,
      status: { $in: ['awaiting_screenshot', 'pending_admin'] }
    },
    {
      $set: {
        screenshotFileId: screenshot.file_id,
        status: 'pending_admin'
      }
    },
    { new: true }
  ) || await MiniAppTaskReview.create({
    userId: user._id,
    telegramId: String(telegramId),
    taskId: task._id,
    referralLink: user.pendingMiniAppTask.referralLink,
    screenshotFileId: screenshot.file_id,
    status: 'pending_admin'
  });

  user.pendingMiniAppTask.reviewId = review._id;
  user.pendingMiniAppTask.stage = 'pending_admin';
  await user.save();

  const caption =
    `Mini app task review\n\n` +
    `Review ID: ${review._id}\n` +
    `User: ${user.telegramFirstName || user.telegramUsername || 'Player'} (${telegramId})\n` +
    `Task: ${task.title}\n` +
    `Reward: ${formatTaskReward(task)}\n` +
    `Referral link: ${user.pendingMiniAppTask.referralLink}`;

  const replyMarkup = {
    inline_keyboard: [[
      { text: 'Confirm reward', callback_data: `${MINIAPP_REVIEW_CALLBACK_PREFIX}:approve:${review._id}` },
      { text: 'Reject', callback_data: `${MINIAPP_REVIEW_CALLBACK_PREFIX}:reject:${review._id}` }
    ]]
  };

  let sent = null;
  for (const target of adminTargets) {
    try {
      sent = await bot.sendPhoto(target, screenshot.file_id, {
        caption,
        reply_markup: replyMarkup
      });
    } catch (error) {
      logger.warn({ err: sanitizeError(error), target, reviewId: review._id.toString() }, 'Failed to send mini app review to admin');
    }
  }

  if (sent) {
    review.adminChatId = String(sent.chat.id);
    review.adminMessageId = sent.message_id;
    await review.save();
  }

  await bot.sendMessage(chatId, `Screenshot submitted for "${task.title}". Admin will verify it soon. Reward is credited only after approval.`);
  return { handled: true };
};

const handleMiniAppReviewCallback = async (query) => {
  const data = String(query.data || '');
  const [, action, reviewId] = data.split(':');
  const adminTelegramId = query.from.id.toString();

  if (!isAdmin(adminTelegramId)) {
    await bot.answerCallbackQuery(query.id, { text: 'Admin only', show_alert: true });
    return;
  }

  const review = await MiniAppTaskReview.findById(reviewId);
  if (!review) {
    await bot.answerCallbackQuery(query.id, { text: 'Review not found', show_alert: true });
    return;
  }

  if (review.status !== 'pending_admin') {
    await bot.answerCallbackQuery(query.id, { text: `Already ${review.status}`, show_alert: true });
    return;
  }

  const user = await User.findById(review.userId);
  const task = await Task.findById(review.taskId);
  if (!user || !task) {
    review.status = 'rejected';
    review.reviewedBy = adminTelegramId;
    review.reviewedAt = new Date();
    review.rejectionReason = 'missing_user_or_task';
    await review.save();
    await bot.answerCallbackQuery(query.id, { text: 'User or task missing', show_alert: true });
    return;
  }

  if (action === 'reject') {
    review.status = 'rejected';
    review.reviewedBy = adminTelegramId;
    review.reviewedAt = new Date();
    review.rejectionReason = 'admin_rejected';
    await review.save();

    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();

    await bot.answerCallbackQuery(query.id, { text: 'Rejected' });
    await bot.editMessageCaption(`Rejected mini app task review\n\nReview ID: ${review._id}\nTask: ${task.title}`, {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id
    }).catch(() => {});
    await bot.sendMessage(user.telegramChatId || user.telegramId, `Your mini app task "${task.title}" was not verified. Please check the referral link and screenshot, then try again.`);
    return;
  }

  try {
    const result = await applyTaskReward({
      user,
      task,
      confirmationMethod: 'admin_screenshot_review',
      referralLink: review.referralLink,
      context: {
        reviewId: review._id,
        reviewedBy: adminTelegramId
      }
    });

    review.status = 'approved';
    review.reviewedBy = adminTelegramId;
    review.reviewedAt = new Date();
    await review.save();

    user.pendingMiniAppTask = { taskId: null, requestedAt: null, referralLink: null, reviewId: null, stage: null };
    await user.save();

    const currencyName = result.rewardCurrency === 'ton' ? 'TON' : result.rewardCurrency === 'tickets' ? 'tickets' : 'coins';
    await bot.answerCallbackQuery(query.id, { text: 'Reward credited' });
    await bot.editMessageCaption(
      `Approved mini app task review\n\n` +
      `Review ID: ${review._id}\n` +
      `Task: ${task.title}\n` +
      `Reward credited: +${result.rewardEarned} ${currencyName}`,
      {
        chat_id: query.message.chat.id,
        message_id: query.message.message_id
      }
    ).catch(() => {});
    await bot.sendMessage(
      user.telegramChatId || user.telegramId,
      `Your task "${task.title}" is verified and reward is credited: +${result.rewardEarned} ${currencyName}.\n\nComplete more tasks and win more.`
    );
  } catch (error) {
    if (error.statusCode === 400) {
      review.status = 'rejected';
      review.reviewedBy = adminTelegramId;
      review.reviewedAt = new Date();
      review.rejectionReason = error.message;
      await review.save();
      await bot.answerCallbackQuery(query.id, { text: error.message, show_alert: true });
      return;
    }

    throw error;
  }
};

const getStarsProviderToken = () => process.env.TELEGRAM_STARS_PROVIDER_TOKEN || '';

const processStarsItemPurchase = async (topup, user, payload) => {
  const itemId = topup.purchase?.itemId || topup.context?.itemId || topup.packageId;
  const item = ECONOMY_ITEMS[itemId];
  if (!item) {
    throw new Error(`purchase_item_not_found:${itemId || 'missing'}`);
  }

  resetDailyEconomyStats(user);
  const count = getNumber(user.economyStats?.[item.counterKey], 0);
  user.economyStats[item.counterKey] = count + 1;
  const granted = applyPurchaseGrant(user, item);
  await user.save();

  const transaction = await EconomyTransaction.create({
    userId: user._id,
    itemId: item.id,
    currencyUsed: 'stars',
    amountCharged: topup.totalAmount,
    basePricing: {
      coins: item.pricing.coins,
      stars: item.pricing.stars,
      ton: item.pricing.ton
    },
    multiplier: topup.purchase?.pricing?.multiplier || 1,
    context: {
      source: topup.context?.source || 'telegram_stars_purchase',
      meta: {
        payload,
        telegramPaymentChargeId: topup.telegramPaymentChargeId || null
      }
    },
    granted
  });

  topup.purchase = {
    ...(topup.purchase?.toObject ? topup.purchase.toObject() : topup.purchase || {}),
    itemId: item.id,
    granted,
    economyTransactionId: transaction._id,
    processedAt: new Date()
  };
};

const processSuccessfulStarsPayment = async (msg) => {
  const payment = msg?.successful_payment;
  if (!payment) return;

  const payload = String(payment.invoice_payload || '');
  if (!payload) {
    logger.warn({ payment }, 'Telegram successful payment missing invoice payload');
    return;
  }

  try {
    const pendingTopup = await StarsTopup.findOne({ payload });
    if (!pendingTopup) {
      logger.warn({ payload }, 'No matching stars topup found for successful payment');
      return;
    }

    if (pendingTopup.status === 'paid') {
      logger.info({ payload, userId: pendingTopup.userId.toString() }, 'Stars payment already processed');
      return;
    }

    if (payment.currency !== 'XTR') {
      pendingTopup.status = 'failed';
      pendingTopup.error = `unexpected_currency:${payment.currency}`;
      await pendingTopup.save();
      logger.warn({ payload, currency: payment.currency }, 'Ignoring non-XTR successful payment');
      return;
    }

    const charged = Number.parseInt(payment.total_amount, 10);
    if (!Number.isFinite(charged) || charged < pendingTopup.totalAmount) {
      pendingTopup.status = 'failed';
      pendingTopup.error = `amount_mismatch:${payment.total_amount}`;
      await pendingTopup.save();
      logger.warn({ payload, charged, expected: pendingTopup.totalAmount }, 'Ignoring underpaid stars topup');
      return;
    }

    const processingTopup = await StarsTopup.findOneAndUpdate(
      { _id: pendingTopup._id, status: 'pending' },
      {
        $set: {
          status: 'processing',
          telegramPaymentChargeId: payment.telegram_payment_charge_id || null,
          providerPaymentChargeId: payment.provider_payment_charge_id || null,
          error: null
        }
      },
      { new: true }
    );

    if (!processingTopup) {
      logger.info({ payload, status: pendingTopup.status }, 'Stars payment already claimed by another handler');
      return;
    }

    const user = await User.findById(processingTopup.userId);
    if (!user) {
      processingTopup.status = 'failed';
      processingTopup.error = 'user_not_found';
      await processingTopup.save();
      logger.warn({ payload, userId: processingTopup.userId.toString() }, 'Stars payment user not found');
      return;
    }

    try {
      if (processingTopup.purpose === 'purchase') {
        await processStarsItemPurchase(processingTopup, user, payload);
      } else {
        user.stars = (user.stars || 0) + processingTopup.starsAmount;
        await user.save();
      }

      processingTopup.status = 'paid';
      processingTopup.paidAt = new Date();
      processingTopup.error = null;
      await processingTopup.save();
    } catch (processingError) {
      processingTopup.status = 'failed';
      processingTopup.error = processingError.message;
      await processingTopup.save();
      throw processingError;
    }

    logger.info({
      payload,
      userId: user._id.toString(),
      purpose: processingTopup.purpose,
      amountCharged: processingTopup.totalAmount,
      granted: processingTopup.purchase?.granted || null
    }, 'Processed Telegram Stars payment confirmation');
  } catch (error) {
    logger.error({ err: sanitizeError(error), payload }, 'Failed to process Telegram stars payment');
  }
};

export const createStarsInvoiceLink = async ({ title, description, payload, amountStars }) => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || token === 'test-bot-token') {
    throw new Error('telegram_bot_not_configured');
  }

  if (!payload) {
    throw new Error('missing_invoice_payload');
  }

  const totalAmount = Number.parseInt(String(amountStars), 10);
  if (!Number.isFinite(totalAmount) || totalAmount < 1) {
    throw new Error('invalid_stars_amount');
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/createInvoiceLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      description,
      payload,
      provider_token: getStarsProviderToken(),
      currency: 'XTR',
      prices: [{ label: title, amount: totalAmount }]
    })
  });

  const data = await response.json();
  if (!data?.ok || !data?.result) {
    throw new Error(data?.description || 'telegram_create_invoice_failed');
  }

  return data.result;
};

/**
 * Process a single payout (simplified version for bot)
 */
const processSinglePayout = async (payout) => {
  try {
    if (!payout) return { success: false, status: 'failed', error: 'missing_payout' };
    if (payout.status === 'paid') return { success: true, status: 'paid' };
    if (isAdmin(payout.telegramId)) {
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

      return { success: false, status: 'failed', error: payout.lastError };
    }
    if (payout.attempts >= getTonPayoutMaxAttempts()) {
      return { success: false, status: 'failed', error: 'max_attempts' };
    }

    if (payout.netAmount <= 0) {
      payout.status = 'failed';
      payout.lastError = 'net_amount_zero';
      await payout.save();
      return { success: false, status: 'failed', error: payout.lastError };
    }

    payout.status = 'processing';
    payout.attempts += 1;
    payout.lastAttemptAt = new Date();
    await payout.save();

    if (getTonPayoutMode() !== 'auto' || !isToncenterConfigured()) {
      payout.status = 'manual';
      payout.lastError = getToncenterConfigError() || 'toncenter_not_configured';
      await payout.save();
      return { success: false, status: 'manual', error: payout.lastError };
    }

    const treasuryCheck = await validateTreasuryWallet();
    if (!treasuryCheck.ok && treasuryCheck.reason === 'wallet_mismatch') {
      payout.status = 'manual';
      payout.lastError = 'treasury_wallet_mismatch';
      payout.providerResponse = treasuryCheck;
      await payout.save();
      return { success: false, status: 'manual', error: payout.lastError };
    }

    const precheck = await getTreasuryPrecheck();
    const treasuryBalanceTon = toFiniteNumber(precheck?.balanceTon, null);
    if (
      precheck?.ready &&
      treasuryBalanceTon !== null &&
      treasuryBalanceTon < payout.netAmount
    ) {
      payout.status = 'pending';
      payout.lastError = 'insufficient_treasury_balance';
      payout.providerResponse = {
        reason: 'insufficient_treasury_balance',
        balanceTon: precheck.balanceTon,
        requiredTon: payout.netAmount
      };
      await payout.save();

      await sendAdminAlert(
        `⚠️ Treasury balance is low for TON payout.\n` +
        `Payout ID: ${payout._id}\n` +
        `Required: ${payout.netAmount} TON\n` +
        `Available: ${precheck.balanceTon || '0'} TON\n` +
        `This payout remains pending.`,
        'treasury_insufficient_balance'
      );

      return { success: false, status: 'pending', error: payout.lastError };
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
      return { success: false, status: 'manual', error: payout.lastError };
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

    return { success: true, status: 'paid' };
  } catch (error) {
    if (error.code === 'WALLET_NOT_INITIALIZED') {
      payout.status = 'manual';
      payout.lastError = `wallet_not_initialized: ${error.details}`;
      payout.providerResponse = { error: error.message, details: error.details };
      await payout.save();
      logger.warn({
        payoutId: payout._id.toString(),
        telegramId: payout.telegramId,
        message: error.details
      }, 'Wallet not initialized - marked manual review');
      return { success: false, status: 'manual', error: payout.lastError };
    }

    if (isTreasuryInsufficientError(error)) {
      payout.status = 'pending';
      payout.lastError = `insufficient_treasury_balance: ${error.message}`;
      payout.providerResponse = { error: error.message };
      await payout.save();

      await sendAdminAlert(
        `⚠️ Treasury balance may be insufficient while processing payout.\n` +
        `Payout ID: ${payout._id}\n` +
        `Amount: ${payout.netAmount} TON\n` +
        `Error: ${error.message}\n` +
        `This payout remains pending.`,
        'treasury_insufficient_balance_error'
      );

      return { success: false, status: 'pending', error: payout.lastError };
    }

    payout.status = 'pending';
    payout.lastError = error.message;
    payout.providerResponse = { error: error.message };
    await payout.save();
    logger.error({
      err: sanitizeError(error),
      payoutId: payout._id.toString(),
      telegramId: payout.telegramId,
      walletAddress: payout.walletAddress,
      amountTon: payout.netAmount,
      message: error.message,
      stack: error.stack
    }, 'Payout processing failed in bot; payout moved back to pending');
    return { success: false, status: 'pending', error: error.message };
  }
};

/**
 * Initialize Telegram Bot
 */
export const initTelegramBot = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  
  if (!token || token === 'test-bot-token') {
    logger.warn('Telegram bot token not configured. Bot features disabled.');
    return null;
  }

  try {
    const webhookUrl = getWebhookUrl();
    const useWebhook = Boolean(webhookUrl);
    bot = new TelegramBot(token, { polling: !useWebhook });

    bot.on('pre_checkout_query', async (query) => {
      try {
        await bot.answerPreCheckoutQuery(query.id, true);
      } catch (error) {
        logger.error({ err: sanitizeError(error), queryId: query.id }, 'Failed to answer pre_checkout_query');
      }
    });

    bot.on('message', async (msg) => {
      if (msg?.successful_payment) {
        await processSuccessfulStarsPayment(msg);
        return;
      }

      if (msg?.photo?.length) {
        try {
          const result = await submitMiniAppScreenshotForReview({
            chatId: msg.chat.id,
            telegramId: msg.from.id.toString(),
            photo: msg.photo
          });

          if (!result.handled) {
            return;
          }
        } catch (error) {
          logger.error({ err: sanitizeError(error), chatId: msg.chat.id }, 'Mini app screenshot review submission failed');
          await bot.sendMessage(msg.chat.id, 'Could not submit that screenshot right now. Please try again later.');
        }
        return;
      }

      const text = String(msg?.text || '').trim();
      if (!text || text.startsWith('/')) {
        return;
      }

      try {
        const result = await collectMiniAppReferralLink({
          chatId: msg.chat.id,
          telegramId: msg.from.id.toString(),
          referralLink: text
        });

        if (!result.handled) {
          return;
        }
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId: msg.chat.id }, 'Mini app referral link submission failed');
        await bot.sendMessage(msg.chat.id, 'Could not save that referral link right now. Please try again later.');
      }
    });

    bot.on('callback_query', async (query) => {
      if (!String(query.data || '').startsWith(`${MINIAPP_REVIEW_CALLBACK_PREFIX}:`)) {
        return;
      }

      try {
        await handleMiniAppReviewCallback(query);
      } catch (error) {
        logger.error({ err: sanitizeError(error), queryId: query.id }, 'Mini app review callback failed');
        await bot.answerCallbackQuery(query.id, { text: 'Review action failed', show_alert: true }).catch(() => {});
      }
    });
    
    // Handle /start command and first-time users
    bot.onText(/\/start(.*)/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const startParam = match[1]?.trim();

      logger.info({ chatId, telegramId, startParam }, 'Received /start command');

      try {
        // Find or update user with chat ID
        const user = await User.findOne({ telegramId });
        const miniAppTaskMatch = /^miniapp_task_(.+)$/i.exec(startParam || '');
        
        if (user) {
          // Update chat ID for existing user
          if (!user.telegramChatId) {
            user.telegramChatId = chatId.toString();
            await user.save();
            logger.info({ telegramId, chatId }, 'Chat ID saved for existing user');
          }

          if (miniAppTaskMatch) {
            await setPendingMiniAppTask({
              chatId,
              telegramId,
              taskId: miniAppTaskMatch[1]
            });
            return;
          }

          // Welcome back message
          const firstName = user.telegramFirstName || 'Player';
          await bot.sendMessage(
            chatId,
            `Welcome back, ${firstName}! 🎮\n\n` +
            `Level: ${user.currentLevel}\n` +
            `Coins: ${user.coins} 💰\n` +
            `TON: ${user.tonBalance || 0} \n\n` +
            `Ready to solve more puzzles? Open the game and keep climbing! 🚀`
          );
        } else {
          if (miniAppTaskMatch) {
            await bot.sendMessage(
              chatId,
              `Open One Move Game once before confirming a mini app task, then come back and send your referral link here.`
            );
            return;
          }

          // New user - send welcome message
          await bot.sendMessage(
            chatId,
            `Welcome to One Move Game! 🎮\n\n` +
            `Ready for a challenge? Each puzzle needs just ONE perfect move! 🧩\n\n` +
            `🎯 Solve puzzles to unlock new levels\n` +
            `💰 Earn coins and climb the leaderboard\n` +
            `💎 Earn TON from top rankings\n\n` +
            `Open the game now and start your journey! 🚀`
          );
        }
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error handling /start command');
        await bot.sendMessage(
          chatId,
          `Something went wrong! Please try again later. 🔧`
        );
      }
    });

    bot.onText(/\/(?:taskcode|confirmtask)(?:\s+([\s\S]+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const referralLink = (match[1] || '').trim();

      if (!referralLink) {
        await bot.sendMessage(chatId, 'Send your mini app referral link after the command, for example: /taskcode https://example.com/app?ref=ABC123');
        return;
      }

      try {
        const result = await collectMiniAppReferralLink({ chatId, telegramId, referralLink });
        if (!result.handled) {
          await bot.sendMessage(chatId, 'No mini app task is waiting for confirmation. Open the mini app task from One Move Game first.');
        }
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Mini app referral link command failed');
        await bot.sendMessage(chatId, 'Could not save that referral link right now. Please try again later.');
      }
    });

    // Admin: /payouts command
    bot.onText(/\/payouts(?:\s+(pending|paid|failed|manual|all))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const status = match[1] || 'pending';

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        const query = status === 'all' ? {} : { status };
        const payouts = await TonPayout.find(query)
          .sort({ createdAt: -1 })
          .limit(20);

        if (payouts.length === 0) {
          await bot.sendMessage(chatId, `📊 No ${status} payouts found.`);
          return;
        }

        let message = `📊 *TON Payouts* (${status})\n\n`;
        payouts.forEach((p, idx) => {
          message += `${idx + 1}. ID: \`${p._id}\`\n`;
          message += `   User: ${p.telegramId}\n`;
          message += `   Amount: ${p.netAmount ?? p.amount} TON\n`;
          message += `   Source: ${p.source} (${p.periodKey})\n`;
          message += `   Status: *${p.status}*\n`;
          message += `   Attempts: ${p.attempts}\n\n`;
        });

        message += `Total: ${payouts.length} records\n`;
        message += `\nUse /process to process pending payouts`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId, status }, 'Admin viewed payouts');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /payouts command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /runengagement command - trigger engagement messages on-demand
    bot.onText(/\/runengagement(?:\s+(.*))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        await bot.sendMessage(chatId, '⏳ Triggering engagement job now...');
        const result = await sendEngagementMessages();
        await bot.sendMessage(chatId,
          `✅ Engagement job completed.\nWeekly: ${result.weekly}\nMonthly: ${result.monthly}\nInactive: ${result.inactive}`
        );
        logger.info({ telegramId, result }, 'Admin triggered engagement job');
      } catch (error) {
        logger.error({ err: sanitizeError(error), telegramId }, 'Admin run engagement failed');
        await bot.sendMessage(chatId, `❌ Error running engagement job: ${error.message}`);
      }
    });

    // Admin: /process command
    bot.onText(/\/process(?:\s+(\d+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const limit = parseInt(match[1]) || 10;

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        await bot.sendMessage(chatId, `⏳ Processing up to ${limit} payouts...`);

        const pending = await TonPayout.find({
          status: { $in: ['pending', 'failed', 'manual'] },
          attempts: { $lt: getTonPayoutMaxAttempts() }
        })
          .sort({ createdAt: 1 })
          .limit(limit);

        if (pending.length === 0) {
          await bot.sendMessage(chatId, '✅ No pending payouts to process.');
          return;
        }

        let processed = 0;
        let manual = 0;
        let failed = 0;
        let stillPending = 0;

        for (const payout of pending) {
          const result = await processSinglePayout(payout);
          processed++;
          if (result.status === 'manual') manual++;
          if (result.status === 'failed') failed++;
          if (result.status === 'pending') stillPending++;
        }

        const message = 
          `✅ *Processing Complete*\n\n` +
          `Processed: ${processed}\n` +
          `Manual review: ${manual}\n` +
          `Failed: ${failed}\n` +
          `Still pending: ${stillPending}\n\n` +
          `Use /payouts to view updated status`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId, processed, manual, failed }, 'Admin processed payouts');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /process command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /requeue command (move failed/manual payouts back to pending)
    bot.onText(/\/requeue(?:\s+(failed|manual|all))?(?:\s+(\d+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const targetStatus = match[1] || 'failed';
      const limit = parseInt(match[2], 10) || 50;

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        const query = targetStatus === 'all'
          ? { status: { $in: ['failed', 'manual'] } }
          : { status: targetStatus };

        const payouts = await TonPayout.find(query)
          .sort({ createdAt: 1 })
          .limit(limit);

        if (!payouts.length) {
          await bot.sendMessage(chatId, `ℹ️ No ${targetStatus} payouts found to requeue.`);
          return;
        }

        for (const payout of payouts) {
          payout.status = 'pending';
          payout.lastError = null;
          payout.providerResponse = null;
          payout.attempts = 0;
          await payout.save();
        }

        await bot.sendMessage(
          chatId,
          `✅ Requeued ${payouts.length} payout(s) to pending.\n` +
          `Filter: ${targetStatus}\n` +
          `Use /process to retry them.`
        );

        logger.info({ telegramId, targetStatus, limit, requeued: payouts.length }, 'Admin requeued payouts');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /requeue command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /precheck command
    bot.onText(/\/precheck/, async (msg) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        const status = await getTreasuryPrecheck();

        const message =
          `🧪 *TON Payout Precheck*\n\n` +
          `Mode: ${status.mode}\n` +
          `Network: ${status.network}\n` +
          `Wallet version: ${status.walletVersion || 'v4'}\n` +
          `Subwallet: ${status.subwalletNumber ?? 0}\n` +
          `Configured: ${status.configured ? '✅' : '❌'}\n` +
          `Wallet match: ${status.walletMatch === false ? '❌' : '✅'}\n` +
          `Wallet active: ${status.walletActivated ? '✅' : '❌'}\n` +
          `State: ${status.walletState || 'unknown'}\n` +
          `Balance: ${status.balanceTon ?? '0'} TON\n` +
          `Seqno: ${status.seqno ?? 'n/a'}\n` +
          `Ready: ${status.ready ? '✅' : '❌'}\n` +
          `Reason: ${status.reason || 'unknown'}\n\n` +
          `Derived wallet:\n${status.derivedWallet || 'n/a'}\n\n` +
          `Expected wallet:\n${status.expectedWallet || 'n/a'}`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId, ready: status.ready, reason: status.reason }, 'Admin ran payout precheck');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /precheck command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /taskcreate and /addtask command
    bot.onText(/\/(?:taskcreate|addtask)(?:\s+([\s\S]+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const rawArgs = (match[1] || '').trim();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      if (!rawArgs || rawArgs.toLowerCase() === 'help') {
        await bot.sendMessage(chatId, getTaskCreateUsage());
        return;
      }

      try {
        const { pairs, hasPairs, hasUnmatchedText } = parseKeyValueArgs(rawArgs);

        if (!hasPairs || hasUnmatchedText) {
          await bot.sendMessage(
            chatId,
            `❌ Could not parse the task command.\n\n${getTaskCreateUsage()}`
          );
          return;
        }

        const taskPayload = buildTaskFromCommandArgs(pairs);
        if (!taskPayload.ok) {
          await bot.sendMessage(
            chatId,
            `❌ ${taskPayload.message}\n\n${getTaskCreateUsage()}`
          );
          return;
        }

        const task = await Task.create(taskPayload.taskData);

        let message =
          `✅ Task Created\n\n` +
          `ID: ${task._id}\n` +
          `Title: ${task.title}\n` +
          `Type: ${task.type}\n` +
          `Reward: ${task.reward}\n` +
          `Order: ${task.order}\n` +
          `Active: ${task.isActive ? 'Yes' : 'No'}`;

        if (task.channelUsername) message += `\nChannel: @${task.channelUsername}`;
        if (task.groupUsername) message += `\nGroup: @${task.groupUsername}`;
        if (task.miniappUrl) message += `\nMini App: ${task.miniappUrl}`;
        if (task.videoUrl) message += `\nVideo: ${task.videoUrl}`;
        if (task.description) message += `\nDescription: ${task.description}`;

        await bot.sendMessage(chatId, message);
        logger.info({
          telegramId,
          taskId: task._id.toString(),
          type: task.type,
          reward: task.reward
        }, 'Admin created task from Telegram bot');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /taskcreate command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /taskmanage and /taskadmin command
    bot.onText(/\/(?:taskmanage|taskadmin)(?:\s+([\s\S]+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const rawArgs = (match[1] || '').trim();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      if (!rawArgs || rawArgs.toLowerCase() === 'help') {
        await bot.sendMessage(chatId, getTaskManageUsage());
        return;
      }

      try {
        const [actionRaw, ...restParts] = rawArgs.split(/\s+/);
        const action = String(actionRaw || '').toLowerCase();

        if (action === 'list') {
          const filter = String(restParts[0] || 'active').toLowerCase();
          const parsedLimit = Number.parseInt(restParts[1] || '20', 10);
          const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 20;

          if (!['active', 'inactive', 'all'].includes(filter)) {
            await bot.sendMessage(chatId, `❌ Invalid list filter.\n\n${getTaskManageUsage()}`);
            return;
          }

          const query = filter === 'all'
            ? {}
            : { isActive: filter === 'active' };

          const tasks = await Task.find(query)
            .sort({ order: 1, createdAt: -1 })
            .limit(limit);

          if (!tasks.length) {
            await bot.sendMessage(chatId, `No ${filter} tasks found.`);
            return;
          }

          let message = `Tasks (${filter}, showing ${tasks.length})\n\n`;
          tasks.forEach((task, index) => {
            message += `${formatTaskSummary(task, index)}\n`;
          });

          await bot.sendMessage(chatId, message.trim());
          return;
        }

        if (action === 'disable' || action === 'enable') {
          const taskId = restParts[0];
          if (!taskId) {
            await bot.sendMessage(chatId, `❌ Task ID is required.\n\n${getTaskManageUsage()}`);
            return;
          }

          const task = await Task.findById(taskId);
          if (!task) {
            await bot.sendMessage(chatId, `❌ Task not found: ${taskId}`);
            return;
          }

          task.isActive = action === 'enable';
          await task.save();

          await bot.sendMessage(
            chatId,
            `✅ Task ${action === 'enable' ? 'enabled' : 'disabled'}.\n` +
            `ID: ${task._id}\n` +
            `Title: ${task.title}\n` +
            `Active: ${task.isActive ? 'Yes' : 'No'}`
          );

          logger.info({
            telegramId,
            taskId: task._id.toString(),
            isActive: task.isActive
          }, 'Admin changed task active status from Telegram bot');
          return;
        }

        if (action === 'edit') {
          const taskId = restParts[0];
          const kvText = restParts.slice(1).join(' ').trim();

          if (!taskId || !kvText) {
            await bot.sendMessage(chatId, `❌ Task ID and update fields are required.\n\n${getTaskManageUsage()}`);
            return;
          }

          const task = await Task.findById(taskId);
          if (!task) {
            await bot.sendMessage(chatId, `❌ Task not found: ${taskId}`);
            return;
          }

          const { pairs, hasPairs, hasUnmatchedText } = parseKeyValueArgs(kvText);
          if (!hasPairs || hasUnmatchedText) {
            await bot.sendMessage(
              chatId,
              `❌ Could not parse the update fields.\n\n${getTaskManageUsage()}`
            );
            return;
          }

          const taskPatch = buildTaskPatchFromCommandArgs(pairs, task);
          if (!taskPatch.ok) {
            await bot.sendMessage(
              chatId,
              `❌ ${taskPatch.message}\n\n${getTaskManageUsage()}`
            );
            return;
          }

          task.title = taskPatch.taskData.title;
          task.description = taskPatch.taskData.description;
          task.type = taskPatch.taskData.type;
          task.reward = taskPatch.taskData.reward;
          task.order = taskPatch.taskData.order;
          task.isActive = taskPatch.taskData.isActive;
          task.channelUsername = taskPatch.taskData.channelUsername;
          task.groupUsername = taskPatch.taskData.groupUsername;
          task.miniappUrl = taskPatch.taskData.miniappUrl;
          task.videoUrl = taskPatch.taskData.videoUrl;
          await task.save();

          let message =
            `✅ Task Updated\n\n` +
            `ID: ${task._id}\n` +
            `Title: ${task.title}\n` +
            `Type: ${task.type}\n` +
            `Reward: ${task.reward}\n` +
            `Order: ${task.order}\n` +
            `Active: ${task.isActive ? 'Yes' : 'No'}`;

          if (task.channelUsername) message += `\nChannel: @${task.channelUsername}`;
          if (task.groupUsername) message += `\nGroup: @${task.groupUsername}`;
          if (task.miniappUrl) message += `\nMini App: ${task.miniappUrl}`;
          if (task.videoUrl) message += `\nVideo: ${task.videoUrl}`;
          if (task.description) message += `\nDescription: ${task.description}`;

          await bot.sendMessage(chatId, message);
          logger.info({
            telegramId,
            taskId: task._id.toString(),
            type: task.type,
            reward: task.reward,
            isActive: task.isActive
          }, 'Admin edited task from Telegram bot');
          return;
        }

        await bot.sendMessage(chatId, `❌ Unknown task action.\n\n${getTaskManageUsage()}`);
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /taskmanage command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /stats command
    bot.onText(/\/stats/, async (msg) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        const [pending, paid, failed, manual, totalUsers] = await Promise.all([
          TonPayout.countDocuments({ status: 'pending' }),
          TonPayout.countDocuments({ status: 'paid' }),
          TonPayout.countDocuments({ status: 'failed' }),
          TonPayout.countDocuments({ status: 'manual' }),
          User.countDocuments({})
        ]);

        const message = 
          `📈 *System Stats*\n\n` +
          `*Payouts:*\n` +
          `Pending: ${pending}\n` +
          `Paid: ${paid}\n` +
          `Failed: ${failed}\n` +
          `Manual: ${manual}\n\n` +
          `*Users:*\n` +
          `Total: ${totalUsers}\n\n` +
          `Commands:\n` +
          `/payouts [status] - View payouts\n` +
          `/process [limit] - Process payouts\n` +
          `/requeue [failed|manual|all] [limit] - Move payouts to pending\n` +
          `/taskcreate or /addtask key=value ... - Create a task\n` +
          `/taskmanage list|edit|disable|enable ... - Manage tasks\n` +
          `/taskcode <referral-link> - Submit mini app proof for admin review\n` +
          `/bonuswin [message] - Start 24h +0.05 TON win campaign for existing users\n` +
          `/precheck - Check payout readiness\n` +
          `/stats - View stats\n` +
          `/brodcast <message> - Broadcast to all users`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId }, 'Admin viewed stats');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /stats command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /brodcast and /broadcast command
    bot.onText(/\/(?:brodcast|broadcast)(?:\s+([\s\S]+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const broadcastMessage = (match[1] || '').trim();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      if (!broadcastMessage) {
        await bot.sendMessage(chatId, 'Usage: /brodcast <message>');
        return;
      }

      try {
        await bot.sendMessage(chatId, '📣 Starting broadcast...');

        const result = await broadcastToUsers(broadcastMessage);

        await bot.sendMessage(
          chatId,
          `✅ *Broadcast Complete*\n\n` +
          `Total users: ${result.totalUsers}\n` +
          `Sent: ${result.sent}\n` +
          `Failed: ${result.failed}`,
          { parse_mode: 'Markdown' }
        );

        logger.info({
          telegramId,
          totalUsers: result.totalUsers,
          sent: result.sent,
          failed: result.failed
        }, 'Admin broadcast completed');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /brodcast command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /bonuswin command
    bot.onText(/\/bonuswin(?:\s+([\s\S]+))?/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const customMessage = (match[1] || '').trim();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        const bonusTon = getExistingUserWinBonusTon();
        const windowHours = getExistingUserWinBonusWindowHours();
        const now = new Date();
        const eligibleUntil = new Date(now.getTime() + windowHours * 60 * 60 * 1000);

        const broadcastMessage = customMessage || (
          `🎁 Special win bonus is live!\n\n` +
          `Win at least 1 game within the next ${windowHours} hours and earn +${bonusTon} TON.\n\n` +
          `Play now and claim your reward! 🚀`
        );

        await bot.sendMessage(chatId, `⏳ Starting ${windowHours}h win-bonus campaign and broadcasting...`);

        const [campaignResult, broadcastResult] = await Promise.all([
          User.updateMany(
            {},
            {
              $set: {
                existingUserWinBonusCampaignAt: now,
                existingUserWinBonusEligibleUntil: eligibleUntil,
                existingUserWinBonusAmountTon: bonusTon,
                existingUserWinBonusAwardedAt: null
              }
            }
          ),
          broadcastToUsers(broadcastMessage)
        ]);

        await bot.sendMessage(
          chatId,
          `✅ *Win Bonus Campaign Started*\n\n` +
          `Bonus: +${bonusTon} TON\n` +
          `Window: ${windowHours} hours\n` +
          `Eligible users set: ${campaignResult.modifiedCount}\n` +
          `Broadcast sent: ${broadcastResult.sent}\n` +
          `Broadcast failed: ${broadcastResult.failed}\n` +
          `Ends at (UTC): ${eligibleUntil.toISOString()}`,
          { parse_mode: 'Markdown' }
        );

        logger.info({
          telegramId,
          bonusTon,
          windowHours,
          campaignUsers: campaignResult.modifiedCount,
          broadcastSent: broadcastResult.sent,
          broadcastFailed: broadcastResult.failed,
          eligibleUntil
        }, 'Admin started existing-user win bonus campaign');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /bonuswin command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    // Admin: /dailybroadcast and /senddaily command - Send daily broadcast on-demand
    bot.onText(/\/(?:dailybroadcast|senddaily)/, async (msg) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();

      if (!isAdmin(telegramId)) {
        await bot.sendMessage(chatId, '❌ Unauthorized. Admin access only.');
        return;
      }

      try {
        await bot.sendMessage(chatId, '📢 Sending leaderboard & engagement reminders to eligible users...');

        const result = await sendEngagementMessages();

        await bot.sendMessage(
          chatId,
          `✅ *Engagement Broadcast Sent*\n\n` +
          `Weekly reminders: ${result.weekly}\n` +
          `Monthly reminders: ${result.monthly}\n` +
          `Inactive user reminders: ${result.inactive}`,
          { parse_mode: 'Markdown' }
        );

        logger.info({
          telegramId,
          sent: result,
        }, 'Admin sent engagement broadcast on-demand');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /dailybroadcast command');
        await bot.sendMessage(chatId, `❌ Error: ${error.message}`);
      }
    });

    if (useWebhook) {
      const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET || undefined;
      bot.setWebHook(webhookUrl, secretToken ? { secret_token: secretToken } : undefined)
        .then(() => {
          logger.info({ webhookUrl }, 'Telegram bot webhook configured');
        })
        .catch((error) => {
          logger.error({ err: sanitizeError(error), webhookUrl }, 'Failed to set Telegram webhook');
        });

      bot.on('webhook_error', (error) => {
        logger.error({ err: sanitizeError(error) }, 'Telegram bot webhook error');
      });
    } else {
      // Handle errors
      bot.on('polling_error', (error) => {
        logger.error({ err: sanitizeError(error) }, 'Telegram bot polling error');
      });
    }

    logger.info('Telegram bot initialized successfully');
    return bot;
  } catch (error) {
    logger.error({ err: sanitizeError(error) }, 'Failed to initialize Telegram bot');
    return null;
  }
};

export const sendAdminAlert = async (message, key = 'alert') => {
  if (!shouldSendAlert(key)) return;

  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  const adminIds = (process.env.TELEGRAM_ADMIN_IDS || '')
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);

  if (!bot) {
    logger.warn('Admin alert skipped: bot not initialized');
    return;
  }

  const targets = adminChatId ? [adminChatId] : adminIds;
  if (!targets.length) {
    logger.warn('Admin alert skipped: no admin chat configured');
    return;
  }

  await Promise.allSettled(
    targets.map((chatId) => bot.sendMessage(chatId, message))
  );
};

export const handleTelegramWebhook = async (req, res) => {
  if (!bot) {
    return res.status(503).send('Bot not initialized');
  }

  const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secretToken) {
    const headerToken = req.headers['x-telegram-bot-api-secret-token'];
    if (headerToken !== secretToken) {
      return res.status(401).send('Unauthorized');
    }
  }

  try {
    bot.processUpdate(req.body);
    return res.sendStatus(200);
  } catch (error) {
    logger.error({ err: sanitizeError(error) }, 'Telegram webhook processing error');
    return res.status(500).send('Webhook error');
  }
};

/**
 * Send daily broadcast to all users
 */
export const sendDailyBroadcast = async () => {
  if (!bot) {
    logger.warn('Bot not initialized, skipping daily broadcast');
    return { sent: 0, failed: 0 };
  }

  try {
    logger.info('Starting daily broadcast');
    const message = 
      `Open today's box (daily active)! ☀️\n\n` +
      `Time to solve today's puzzle challenge! 🎮\n\n` +
      `🔥 Daily puzzles are waiting\n` +
      `🏆 Check the leaderboard standings\n` +
      `💰 Complete tasks for bonus coins\n\n` +
      `Open One Move Game now and keep your streak alive! 🚀`;

    const { sent, failed } = await broadcastToUsers(message);

    logger.info({ sent, failed }, 'Daily broadcast completed');
    return { sent, failed };
  } catch (error) {
    logger.error({ err: sanitizeError(error) }, 'Error during daily broadcast');
    return { sent: 0, failed: 0, error: error.message };
  }
};

/**
 * Schedule daily broadcast at configured local time (default 08:00 Asia/Kolkata)
 */
export const scheduleDailyBroadcast = () => {
  if (dailyBroadcastSchedulerStarted) {
    logger.info('Daily broadcast scheduler already running');
    return;
  }

  dailyBroadcastSchedulerStarted = true;

  const scheduleNextBroadcast = () => {
    const now = new Date();
    const timeZone = getBroadcastTimeZone();
    const targetHour = getBroadcastHour();
    const targetMinute = getBroadcastMinute();

    const zonedNow = getTimePartsInZone(now, timeZone);
    let scheduledDate = {
      year: zonedNow.year,
      month: zonedNow.month,
      day: zonedNow.day
    };

    const hasPassedToday =
      zonedNow.hour > targetHour ||
      (zonedNow.hour === targetHour && zonedNow.minute >= targetMinute);

    if (hasPassedToday) {
      const dayCursor = new Date(Date.UTC(zonedNow.year, zonedNow.month - 1, zonedNow.day));
      dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
      scheduledDate = {
        year: dayCursor.getUTCFullYear(),
        month: dayCursor.getUTCMonth() + 1,
        day: dayCursor.getUTCDate()
      };
    }

    const scheduledTime = zonedDateTimeToUtc({
      year: scheduledDate.year,
      month: scheduledDate.month,
      day: scheduledDate.day,
      hour: targetHour,
      minute: targetMinute
    }, timeZone);

    const delay = Math.max(1000, scheduledTime.getTime() - now.getTime());
    
    logger.info({ 
      timeZone,
      targetTime: `${String(targetHour).padStart(2, '0')}:${String(targetMinute).padStart(2, '0')}`,
      nextBroadcastUtc: scheduledTime.toISOString(),
      delayMinutes: Math.round(delay / 60000)
    }, 'Scheduled next daily broadcast');

    dailyBroadcastTimer = setTimeout(async () => {
      await sendDailyBroadcast();
      scheduleNextBroadcast(); // Schedule next one
    }, delay);

    if (typeof dailyBroadcastTimer.unref === 'function') {
      dailyBroadcastTimer.unref();
    }
  };

  scheduleNextBroadcast();
};

/**
 * Send engagement messages: leaderboard reminders and inactive win-bonus offers
 */
export const sendEngagementMessages = async () => {
  if (!bot) {
    logger.warn('Bot not initialized, skipping engagement messages');
    return { weekly: 0, monthly: 0, inactive: 0 };
  }

  const now = new Date();
  const batchLimit = getEngagementBatchLimit();
  const delayMs = getEngagementSendDelayMs();

  // helpers for period keys
  const getIsoWeek = (date = new Date()) => {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return { year: d.getUTCFullYear(), week: weekNo };
  };

  const getPeriodKey = (type, date = new Date()) => {
    if (type === 'weekly') {
      const { year, week } = getIsoWeek(date);
      return `${year}-${String(week).padStart(2, '0')}`;
    }
    if (type === 'monthly') {
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      return `${year}-${month}`;
    }
    return null;
  };

  let weeklyCount = 0;
  let monthlyCount = 0;
  let inactiveCount = 0;

  try {
    // WEEKLY reminders
    const weekKey = getPeriodKey('weekly');
    const weeklyCooldownH = getEngagementCooldownHours('TELEGRAM_ENGAGEMENT_COOLDOWN_WEEKLY_HOURS', 24);
    const weeklyQuery = {
      telegramChatId: { $exists: true, $ne: null },
      currentLevel: { $gte: Number(process.env.WEEKLY_MIN_LEVEL || 5) },
      tickets: { $gte: Number(process.env.WEEKLY_ENTRY_TICKETS || 2) },
      createdAt: { $lte: new Date(Date.now() - (Number(process.env.LEADERBOARD_MIN_ACCOUNT_AGE_DAYS || 3) * 24 * 60 * 60 * 1000)) }
    };

    const weeklyUsers = await User.find(weeklyQuery)
      .limit(batchLimit)
      .select('telegramId telegramChatId engagementMessageStats')
      .lean();

    for (const u of weeklyUsers) {
      try {
        const telegramId = u.telegramId ? String(u.telegramId) : null;
        if (!telegramId) continue;

        const alreadyEntered = await LeaderboardEntry.findOne({ type: 'weekly', periodKey: weekKey, telegramId }).lean();
        if (alreadyEntered) continue;

        const lastSent = u.engagementMessageStats?.weeklyLeaderboardReminderAt ? new Date(u.engagementMessageStats.weeklyLeaderboardReminderAt) : null;
        if (lastSent && (now.getTime() - lastSent.getTime()) < weeklyCooldownH * 3600000) continue;

        const chatId = u.telegramChatId;
        const message =
          `🏆 Weekly leaderboard is open!
You have enough tickets to enter the weekly leaderboard. Use your tickets to join and compete for TON rewards. Open the game and enter now to secure your spot!`;

        await bot.sendMessage(chatId, message);
        weeklyCount++;
        await User.updateOne({ _id: u._id }, { $set: { 'engagementMessageStats.weeklyLeaderboardReminderAt': new Date() } }).exec();
        await new Promise(resolve => setTimeout(resolve, delayMs));
      } catch (err) {
        logger.warn({ err: sanitizeError(err), user: u }, 'Failed weekly engagement send');
      }
    }

    // MONTHLY reminders
    const monthKey = getPeriodKey('monthly');
    const monthlyCooldownH = getEngagementCooldownHours('TELEGRAM_ENGAGEMENT_COOLDOWN_MONTHLY_HOURS', 72);
    const monthlyQuery = {
      telegramChatId: { $exists: true, $ne: null },
      currentLevel: { $gte: Number(process.env.MONTHLY_MIN_LEVEL || 7) },
      tickets: { $gte: Number(process.env.MONTHLY_ENTRY_TICKETS || 5) },
      createdAt: { $lte: new Date(Date.now() - (Number(process.env.LEADERBOARD_MIN_ACCOUNT_AGE_DAYS || 3) * 24 * 60 * 60 * 1000)) }
    };

    const monthlyUsers = await User.find(monthlyQuery)
      .limit(batchLimit)
      .select('telegramId telegramChatId engagementMessageStats')
      .lean();

    for (const u of monthlyUsers) {
      try {
        const telegramId = u.telegramId ? String(u.telegramId) : null;
        if (!telegramId) continue;

        const alreadyEntered = await LeaderboardEntry.findOne({ type: 'monthly', periodKey: monthKey, telegramId }).lean();
        if (alreadyEntered) continue;

        const lastSent = u.engagementMessageStats?.monthlyLeaderboardReminderAt ? new Date(u.engagementMessageStats.monthlyLeaderboardReminderAt) : null;
        if (lastSent && (now.getTime() - lastSent.getTime()) < monthlyCooldownH * 3600000) continue;

        const chatId = u.telegramChatId;
        const message =
          `🏆 Monthly leaderboard is open!
You meet the requirements — you can enter the monthly leaderboard now using your tickets. Compete for the top TON prizes. Open the game and join today!`;

        await bot.sendMessage(chatId, message);
        monthlyCount++;
        await User.updateOne({ _id: u._id }, { $set: { 'engagementMessageStats.monthlyLeaderboardReminderAt': new Date() } }).exec();
        await new Promise(resolve => setTimeout(resolve, delayMs));
      } catch (err) {
        logger.warn({ err: sanitizeError(err), user: u }, 'Failed monthly engagement send');
      }
    }

    // INACTIVE win-bonus reminders: set per-user campaign for win-one-game bonus
    const inactiveDays = getInactiveReminderDays();
    const inactiveCooldownH = getEngagementCooldownHours('TELEGRAM_ENGAGEMENT_COOLDOWN_INACTIVE_HOURS', 72);
    const cutoff = new Date(Date.now() - inactiveDays * 24 * 60 * 60 * 1000);

    const inactiveQuery = {
      telegramChatId: { $exists: true, $ne: null },
      lastActiveAt: { $lte: cutoff }
    };

    const inactiveUsers = await User.find(inactiveQuery)
      .limit(batchLimit)
      .select('telegramId telegramChatId engagementMessageStats existingUserWinBonusCampaignAt existingUserWinBonusEligibleUntil')
      .exec();

    const bonusTon = getExistingUserWinBonusTon();
    const windowHours = getExistingUserWinBonusWindowHours();

    for (const u of inactiveUsers) {
      try {
        const lastSent = u.engagementMessageStats?.inactiveWinBonusReminderAt ? new Date(u.engagementMessageStats.inactiveWinBonusReminderAt) : null;
        if (lastSent && (now.getTime() - lastSent.getTime()) < inactiveCooldownH * 3600000) continue;

        // Only set a campaign if none active
        const eligibleUntil = u.existingUserWinBonusEligibleUntil ? new Date(u.existingUserWinBonusEligibleUntil) : null;
        if (eligibleUntil && eligibleUntil.getTime() > Date.now()) continue;

        // Set campaign fields on user
        u.existingUserWinBonusCampaignAt = now;
        u.existingUserWinBonusEligibleUntil = new Date(now.getTime() + windowHours * 3600000);
        u.existingUserWinBonusAmountTon = bonusTon;
        u.existingUserWinBonusAwardedAt = null;

        const chatId = u.telegramChatId;
        const message =
          `🎁 We miss you! Win one game within the next ${windowHours} hours and claim ${bonusTon} TON as a bonus. Open the game now and take one winning move!`;

        await bot.sendMessage(chatId, message);
        inactiveCount++;

        // persist changes and reminder timestamp
        u.engagementMessageStats = u.engagementMessageStats || {};
        u.engagementMessageStats.inactiveWinBonusReminderAt = now;
        await u.save();

        await new Promise(resolve => setTimeout(resolve, delayMs));
      } catch (err) {
        logger.warn({ err: sanitizeError(err), user: u }, 'Failed inactive engagement send');
      }
    }
  } catch (error) {
    logger.error({ err: sanitizeError(error) }, 'Error sending engagement messages');
  }

  logger.info({ weeklyCount, monthlyCount, inactiveCount }, 'Engagement messages completed');
  return { weekly: weeklyCount, monthly: monthlyCount, inactive: inactiveCount };
};

/**
 * Schedule engagement messages at configured local time
 */
export const scheduleEngagementMessages = () => {
  if (engagementMessageSchedulerStarted) {
    logger.info('Engagement message scheduler already running');
    return;
  }

  engagementMessageSchedulerStarted = true;

  const scheduleNext = () => {
    const now = new Date();
    const timeZone = getBroadcastTimeZone();
    const targetHour = getEngagementMessageHour();
    const targetMinute = getEngagementMessageMinute();

    const zonedNow = getTimePartsInZone(now, timeZone);
    let scheduledDate = { year: zonedNow.year, month: zonedNow.month, day: zonedNow.day };

    const hasPassedToday = zonedNow.hour > targetHour || (zonedNow.hour === targetHour && zonedNow.minute >= targetMinute);
    if (hasPassedToday) {
      const dayCursor = new Date(Date.UTC(zonedNow.year, zonedNow.month - 1, zonedNow.day));
      dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
      scheduledDate = { year: dayCursor.getUTCFullYear(), month: dayCursor.getUTCMonth() + 1, day: dayCursor.getUTCDate() };
    }

    const scheduledTime = zonedDateTimeToUtc({ year: scheduledDate.year, month: scheduledDate.month, day: scheduledDate.day, hour: targetHour, minute: targetMinute }, timeZone);
    const delay = Math.max(1000, scheduledTime.getTime() - now.getTime());

    logger.info({ timeZone, targetTime: `${String(targetHour).padStart(2, '0')}:${String(targetMinute).padStart(2, '0')}`, nextRunUtc: scheduledTime.toISOString(), delayMinutes: Math.round(delay / 60000) }, 'Scheduled next engagement messages');

    engagementMessageTimer = setTimeout(async () => {
      await sendEngagementMessages();
      scheduleNext();
    }, delay);

    if (typeof engagementMessageTimer.unref === 'function') engagementMessageTimer.unref();
  };

  scheduleNext();
};

/**
 * Get bot instance
 */
export const getBot = () => bot;
export const getTelegramWebhookPath = () => getWebhookPath();

export default {
  initTelegramBot,
  sendDailyBroadcast,
  scheduleDailyBroadcast,
  sendEngagementMessages,
  scheduleEngagementMessages,
  getBot,
  getTelegramWebhookPath,
  handleTelegramWebhook
};
