import TelegramBot from 'node-telegram-bot-api';
import User from '../models/User.js';
import TonPayout from '../models/TonPayout.js';
import StarsTopup from '../models/StarsTopup.js';
import EconomyTransaction from '../models/EconomyTransaction.js';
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
const getExistingUserWinBonusTon = () => {
  const value = Number(process.env.EXISTING_USER_WIN_BONUS_TON || 0.05);
  return Number.isFinite(value) ? Math.max(0, value) : 0.05;
};
const getExistingUserWinBonusWindowHours = () => {
  const value = Number.parseInt(process.env.EXISTING_USER_WIN_BONUS_WINDOW_HOURS || '24', 10);
  return Number.isFinite(value) ? Math.max(1, value) : 24;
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
      `Good morning! ☀️\n\n` +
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
