import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pino from 'pino';
import pinoHttp from 'pino-http';
import rateLimit from 'express-rate-limit';
import connectDB from './config/db.js';

// Routes
import authRoutes from './routes/auth.js';
import dailyPuzzleRoutes from './routes/dailyPuzzle.js';
import userRoutes from './routes/user.js';
import tasksRoutes from './routes/tasks.js';
import gameRoutes from './routes/game.js';
import configRoutes from './routes/config.js';
import monetagPostbackRoutes from './routes/monetag.js';
import adminRoutes from './routes/admin.js';
import leaderboardRoutes, { startLeaderboardRewardScheduler } from './routes/leaderboards.js';
import { 
  initTelegramBot, 
  scheduleDailyBroadcast, 
  scheduleEngagementMessages,
  sendAdminAlert,
  handleTelegramWebhook,
  getTelegramWebhookPath
} from './services/telegramBot.js';

// Load environment variables
dotenv.config();

if (process.env.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET) {
    console.error('Missing JWT_SECRET in production');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) {
    console.error('Missing MONGODB_URI in production');
    process.exit(1);
  }
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.error('Missing TELEGRAM_BOT_TOKEN in production');
    process.exit(1);
  }
}

// Connect to MongoDB
connectDB();

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: {
    service: 'one-move-game-backend'
  }
});

const app = express();

const corsOrigins = (process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = corsOrigins.length
  ? { origin: corsOrigins }
  : (process.env.NODE_ENV === 'production' ? { origin: false } : { origin: true });

const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60 * 1000;
const rateLimitMax = Number(process.env.RATE_LIMIT_MAX) || 120;
const authRateLimitMax = Number(process.env.AUTH_RATE_LIMIT_MAX) || 30;

const apiLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  max: rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false
});

const authLimiter = rateLimit({
  windowMs: rateLimitWindowMs,
  max: authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false
});

// Middleware
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(pinoHttp({ logger }));
app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'One Move Game Backend is running',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/daily-puzzle', dailyPuzzleRoutes);
app.use('/api/user', userRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/game', gameRoutes);
app.use('/api/config', configRoutes);
app.use('/api/leaderboards', leaderboardRoutes);
app.use('/api/postback/monetag', monetagPostbackRoutes);
app.use('/api/admin', adminRoutes);

// Telegram webhook
app.post(getTelegramWebhookPath(), express.json(), handleTelegramWebhook);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  req.log.error({ err }, 'Unhandled error');
  if (process.env.NODE_ENV === 'production') {
    const status = err.status || 500;
    const message = `[Backend Error] ${req.method} ${req.originalUrl} status=${status} msg=${err.message || 'unknown'}`;
    sendAdminAlert(message, `http-${status}`).catch(() => {});
  }
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
  logger.info({
    port: PORT,
    env: process.env.NODE_ENV || 'development',
    serverUrl: `http://localhost:${PORT}`,
    healthUrl: `http://localhost:${PORT}/health`
  }, 'Server started');
});

startLeaderboardRewardScheduler();

// Initialize Telegram Bot
initTelegramBot();
scheduleDailyBroadcast();
scheduleEngagementMessages();

// Optional self-ping to keep free hosting awake
const selfPingUrl = process.env.SELF_PING_URL;
const selfPingIntervalMs = Number(process.env.SELF_PING_INTERVAL_MS) || 5 * 60 * 1000;

if (selfPingUrl) {
  const ping = async () => {
    try {
      const response = await fetch(selfPingUrl, { method: 'GET' });
      logger.info({
        url: selfPingUrl,
        status: response.status
      }, 'Self-ping succeeded');
    } catch (error) {
      logger.warn({ err: error, url: selfPingUrl }, 'Self-ping failed');
    }
  };

  // Initial ping then interval
  ping();
  const timer = setInterval(ping, selfPingIntervalMs);
  timer.unref();
}

// Handle server errors
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    logger.error({ err: error, port: PORT }, 'Port already in use');
    sendAdminAlert(`[Backend Error] Port in use: ${PORT}`, 'server-eaddrinuse').catch(() => {});
    process.exit(1);
  } else {
    logger.error({ err: error }, 'Server error');
    sendAdminAlert(`[Backend Error] Server error: ${error.message}`, 'server-error').catch(() => {});
    process.exit(1);
  }
});

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
  sendAdminAlert(`[Backend Error] Unhandled rejection: ${reason?.message || String(reason)}`, 'unhandled-rejection').catch(() => {});
});

process.on('uncaughtException', (error) => {
  logger.error({ err: error }, 'Uncaught exception');
  sendAdminAlert(`[Backend Error] Uncaught exception: ${error.message}`, 'uncaught-exception').catch(() => {});
});

// Graceful shutdown
process.on('SIGINT', () => {
  logger.info('Shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  logger.info('Shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

export default app;
