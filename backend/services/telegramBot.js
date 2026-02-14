import TelegramBot from 'node-telegram-bot-api';
import User from '../models/User.js';
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'telegram-bot' }
});

let bot = null;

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
    bot = new TelegramBot(token, { polling: true });
    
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
            `Stars: ${user.stars} ⭐\n\n` +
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
            `⭐ Win stars from top rankings\n\n` +
            `Open the game now and start your journey! 🚀`
          );
        }
      } catch (error) {
        logger.error({ err: error, chatId }, 'Error handling /start command');
        await bot.sendMessage(
          chatId,
          `Something went wrong! Please try again later. 🔧`
        );
      }
    });

    // Handle errors
    bot.on('polling_error', (error) => {
      logger.error({ err: error }, 'Telegram bot polling error');
    });

    logger.info('Telegram bot initialized successfully');
    return bot;
  } catch (error) {
    logger.error({ err: error }, 'Failed to initialize Telegram bot');
    return null;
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
    logger.error({ err: error }, 'Error during daily broadcast');
    return { sent: 0, failed: 0, error: error.message };
  }
};

/**
 * Schedule daily broadcast at 8 AM UTC
 */
export const scheduleDailyBroadcast = () => {
  const scheduleNextBroadcast = () => {
    const now = new Date();
    const scheduledTime = new Date();
    scheduledTime.setUTCHours(8, 0, 0, 0);

    // If 8 AM today has passed, schedule for tomorrow
    if (now >= scheduledTime) {
      scheduledTime.setUTCDate(scheduledTime.getUTCDate() + 1);
    }

    const delay = scheduledTime - now;
    
    logger.info({ 
      nextBroadcast: scheduledTime.toISOString(),
      delayMinutes: Math.round(delay / 60000)
    }, 'Scheduled next daily broadcast');

    setTimeout(async () => {
      await sendDailyBroadcast();
      scheduleNextBroadcast(); // Schedule next one
    }, delay);
  };

  scheduleNextBroadcast();
};

/**
 * Get bot instance
 */
export const getBot = () => bot;

export default {
  initTelegramBot,
  sendDailyBroadcast,
  scheduleDailyBroadcast,
  getBot
};
