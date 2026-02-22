import TelegramBot from 'node-telegram-bot-api';
import User from '../models/User.js';
import TonPayout from '../models/TonPayout.js';
import pino from 'pino';
import {
  isToncenterConfigured,
  sendTonTransfer,
  getToncenterConfigError,
  validateTreasuryWallet,
  getTreasuryPrecheck
} from './toncenter.js';
import { sanitizeError } from '../utils/safeError.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'telegram-bot' }
});

let bot = null;
const lastAlertAt = new Map();
let dailyBroadcastTimer = null;
let dailyBroadcastSchedulerStarted = false;

const getTonPayoutMode = () => process.env.TON_PAYOUT_MODE || 'manual';
const getTonPayoutMaxAttempts = () => {
  const value = Number.parseInt(process.env.TON_PAYOUT_MAX_ATTEMPTS || '5', 10);
  return Number.isFinite(value) ? value : 5;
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

/**
 * Check if user is admin
 */
const isAdmin = (telegramId) => {
  const adminIds = (process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(id => id.trim());
  return adminIds.includes(String(telegramId));
};

/**
 * Process a single payout (simplified version for bot)
 */
const processSinglePayout = async (payout) => {
  try {
    if (!payout) return { success: false, status: 'failed', error: 'missing_payout' };
    if (payout.status === 'paid') return { success: true, status: 'paid' };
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

    payout.status = 'failed';
    payout.lastError = error.message;
    await payout.save();
    logger.error({
      err: sanitizeError(error),
      payoutId: payout._id.toString(),
      telegramId: payout.telegramId,
      walletAddress: payout.walletAddress,
      amountTon: payout.netAmount,
      message: error.message,
      stack: error.stack
    }, 'Payout processing failed in bot');
    return { success: false, status: 'failed', error: error.message };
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
    
    // Handle /start command and first-time users
    bot.onText(/\/start(.*)/, async (msg, match) => {
      const chatId = msg.chat.id;
      const telegramId = msg.from.id.toString();
      const startParam = match[1]?.trim();

      logger.info({ chatId, telegramId, startParam }, 'Received /start command');

      try {
        // Find or update user with chat ID
        const user = await User.findOne({ telegramId });
        
        if (user) {
          // Update chat ID for existing user
          if (!user.telegramChatId) {
            user.telegramChatId = chatId.toString();
            await user.save();
            logger.info({ telegramId, chatId }, 'Chat ID saved for existing user');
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
          status: { $in: ['pending', 'failed'] },
          attempts: { $lt: 5 }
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

        for (const payout of pending) {
          const result = await processSinglePayout(payout);
          processed++;
          if (result.status === 'manual') manual++;
          if (result.status === 'failed') failed++;
        }

        const message = 
          `✅ *Processing Complete*\n\n` +
          `Processed: ${processed}\n` +
          `Manual review: ${manual}\n` +
          `Failed: ${failed}\n\n` +
          `Use /payouts to view updated status`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId, processed, manual, failed }, 'Admin processed payouts');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /process command');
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
          `/precheck - Check payout readiness\n` +
          `/stats - View stats`;

        await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
        logger.info({ telegramId }, 'Admin viewed stats');
      } catch (error) {
        logger.error({ err: sanitizeError(error), chatId }, 'Error in /stats command');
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
    const users = await User.find({ 
      telegramChatId: { $exists: true, $ne: null } 
    }).select('telegramChatId telegramFirstName');

    logger.info({ totalUsers: users.length }, 'Starting daily broadcast');

    let sent = 0;
    let failed = 0;
    const message = 
      `Good morning! ☀️\n\n` +
      `Time to solve today's puzzle challenge! 🎮\n\n` +
      `🔥 Daily puzzles are waiting\n` +
      `🏆 Check the leaderboard standings\n` +
      `💰 Complete tasks for bonus coins\n\n` +
      `Open One Move Game now and keep your streak alive! 🚀`;

    for (const user of users) {
      try {
        await bot.sendMessage(user.telegramChatId, message);
        sent++;
        // Rate limiting: wait 50ms between messages
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (error) {
        failed++;
        logger.warn({ 
          telegramChatId: user.telegramChatId, 
          err: error.message 
        }, 'Failed to send message to user');
        
        // If user blocked the bot, clear their chat ID
        if (error.response?.statusCode === 403) {
          user.telegramChatId = null;
          await user.save();
        }
      }
    }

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
 * Get bot instance
 */
export const getBot = () => bot;
export const getTelegramWebhookPath = () => getWebhookPath();

export default {
  initTelegramBot,
  sendDailyBroadcast,
  scheduleDailyBroadcast,
  getBot,
  getTelegramWebhookPath,
  handleTelegramWebhook
};
