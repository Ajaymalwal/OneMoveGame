import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pino from 'pino';
import pinoHttp from 'pino-http';
import connectDB from './config/db.js';

// Routes
import authRoutes from './routes/auth.js';
import dailyPuzzleRoutes from './routes/dailyPuzzle.js';
import userRoutes from './routes/user.js';
import tasksRoutes from './routes/tasks.js';
import gameRoutes from './routes/game.js';
import configRoutes from './routes/config.js';
import leaderboardRoutes, { startLeaderboardRewardScheduler } from './routes/leaderboards.js';

// Load environment variables
dotenv.config();

// Connect to MongoDB
connectDB();

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: {
    service: 'one-move-game-backend'
  }
});

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(pinoHttp({ logger }));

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

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  req.log.error({ err }, 'Unhandled error');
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

// Handle server errors
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    logger.error({ err: error, port: PORT }, 'Port already in use');
    process.exit(1);
  } else {
    logger.error({ err: error }, 'Server error');
    process.exit(1);
  }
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
