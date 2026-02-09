import express from 'express';
import DailyPuzzle from '../models/DailyPuzzle.js';
import DailyPuzzleAttempt from '../models/DailyPuzzleAttempt.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import User from '../models/User.js';
import SuspiciousLog from '../models/SuspiciousLog.js';
import { protect } from '../middleware/auth.js';
import { generateDailyPuzzle, applyMove, checkWinCondition, isValidMove } from '../utils/puzzle.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const DAILY_REWARD = getNumber(process.env.REWARD_PUZZLE_WIN, 50);
const DAILY_MIN_LEVEL = getNumber(process.env.DAILY_LEADERBOARD_MIN_LEVEL, 3);
const MIN_SOLVE_TIME_MS = getNumber(process.env.SUSPICIOUS_MIN_SOLVE_MS, 1500);
const DAILY_MAX_RETRIES = getNumber(process.env.DAILY_PUZZLE_MAX_RETRIES, 3);
const DAILY_MAX_ATTEMPTS = DAILY_MAX_RETRIES + 1;

// Helper function to get today's date
const getTodayDate = () => {
  const now = new Date();
  return now.toISOString().split('T')[0];
};

const getUsername = (user) =>
  user.telegramUsername || user.username || user.telegramFirstName || 'Player';

const getTelegramId = (user) => (user.telegramId ? String(user.telegramId) : null);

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

/**
 * @route   GET /api/daily-puzzle/today
 * @desc    Get today's daily puzzle
 * @access  Private
 */
router.get('/today', protect, async (req, res) => {
  try {
    const today = getTodayDate();

    // Check if puzzle exists in DB
    let puzzle = await DailyPuzzle.findOne({ date: today });

    // If not, generate and save it
    if (!puzzle) {
      const generatedPuzzle = generateDailyPuzzle(today);
      puzzle = await DailyPuzzle.create({
        date: today,
        grid: generatedPuzzle.grid,
        target: generatedPuzzle.target,
        solution: generatedPuzzle.solution
      });

      if (process.env.NODE_ENV === 'development') {
        console.log('🗓️ Daily puzzle generated', {
          date: today,
          puzzleId: puzzle._id.toString(),
          solution: generatedPuzzle.solution
        });
      }
    }

    // Ensure an attempt exists to track start time
    let attempt = await DailyPuzzleAttempt.findOne({
      userId: req.user._id,
      date: today
    });

    if (!attempt) {
      attempt = await DailyPuzzleAttempt.create({
        userId: req.user._id,
        date: today,
        solved: false,
        coinsEarned: 0,
        timeToSolve: null,
        hasSubmitted: false,
        startedAt: new Date(),
        attempts: 0
      });
    }

    const attempts = attempt.attempts || 0;
    const hasPlayed = attempt.hasSubmitted || attempt.solved || attempts >= DAILY_MAX_ATTEMPTS;

    res.json({
      puzzle: {
        id: puzzle._id,
        date: puzzle.date,
        grid: puzzle.grid,
        target: puzzle.target,
        reward: DAILY_REWARD
      },
      hasPlayed,
      solved: hasPlayed ? attempt.solved : false,
      timeToSolve: hasPlayed ? attempt.timeToSolve : null,
      attempts,
      maxRetries: DAILY_MAX_RETRIES,
      maxAttempts: DAILY_MAX_ATTEMPTS
    });
  } catch (error) {
    console.error('Get daily puzzle error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/daily-puzzle/submit
 * @desc    Submit daily puzzle attempt
 * @access  Private
 */
router.post('/submit', protect, async (req, res) => {
  try {
    const { puzzleId, move } = req.body;
    const today = getTodayDate();

    if (!puzzleId || !isValidMove(move)) {
      return res.status(400).json({ message: 'Invalid move submission' });
    }

    const puzzle = await DailyPuzzle.findById(puzzleId);
    if (!puzzle || puzzle.date !== today) {
      return res.status(404).json({ message: 'Daily puzzle not found' });
    }

    let attempt = await DailyPuzzleAttempt.findOne({
      userId: req.user._id,
      date: today
    });

    const attemptsSoFar = attempt?.attempts || 0;
    if (attempt?.hasSubmitted || attempt?.solved || attemptsSoFar >= DAILY_MAX_ATTEMPTS) {
      return res.status(400).json({ message: 'Already played today' });
    }

    if (!attempt) {
      attempt = await DailyPuzzleAttempt.create({
        userId: req.user._id,
        date: today,
        solved: false,
        coinsEarned: 0,
        timeToSolve: null,
        hasSubmitted: false,
        startedAt: new Date(),
        attempts: 0
      });
    }

    const resultGrid = applyMove(puzzle.grid, move);
    const win = checkWinCondition(resultGrid, puzzle.target);
    const coinsDelta = win ? DAILY_REWARD : 0;

    const now = new Date();
    const timeToSolve = win && attempt.startedAt
      ? now.getTime() - new Date(attempt.startedAt).getTime()
      : null;

    const wasLocked = Boolean(attempt.hasSubmitted);
    const nextAttempts = (attempt.attempts || 0) + 1;
    const isLocked = win || nextAttempts >= DAILY_MAX_ATTEMPTS;

    attempt.solved = win;
    attempt.timeToSolve = timeToSolve;
    attempt.coinsEarned = coinsDelta;
    attempt.completedAt = isLocked ? now : attempt.completedAt;
    attempt.hasSubmitted = isLocked;
    attempt.attemptedAt = now;
    attempt.attempts = nextAttempts;
    await attempt.save();

    // Update user coins and stats
    const user = await User.findById(req.user._id);
    user.coins += coinsDelta;
    if (!wasLocked && isLocked) {
      user.dailyPuzzleStats.totalPlayed += 1;
    }

    let leaderboardUpdated = false;

    if (win && !wasLocked) {
      user.dailyPuzzleStats.totalSolved += 1;
      user.dailyPuzzleStats.currentStreak += 1;
      if (user.dailyPuzzleStats.currentStreak > user.dailyPuzzleStats.bestStreak) {
        user.dailyPuzzleStats.bestStreak = user.dailyPuzzleStats.currentStreak;
      }

      if (timeToSolve !== null && timeToSolve < MIN_SOLVE_TIME_MS) {
        await logSuspicious(req, user, 'daily_solve_too_fast', { timeToSolve });
      }

      if (user.currentLevel >= DAILY_MIN_LEVEL) {
        const telegramId = getTelegramId(user);
        if (telegramId) {
          await LeaderboardEntry.updateOne(
            { type: 'daily_puzzle', periodKey: today, telegramId },
            {
              $setOnInsert: {
                type: 'daily_puzzle',
                periodKey: today,
                telegramId,
                username: getUsername(user),
                score: timeToSolve || 0
              }
            },
            { upsert: true }
          );
          leaderboardUpdated = true;
        }
      }
    } else if (isLocked && !wasLocked) {
      user.dailyPuzzleStats.currentStreak = 0;
    }

    await user.save();
    if (coinsDelta) {
      await updateCoinLeaderboards(user, coinsDelta);
    }

    // Update puzzle stats
    await DailyPuzzle.findOneAndUpdate(
      { date: today },
      {
        $inc: {
          totalAttempts: 1,
          totalSolved: win ? 1 : 0
        }
      }
    );

    res.json({
      win,
      coinsDelta,
      newCoinBalance: user.coins,
      leaderboardUpdated,
      attempts: attempt.attempts,
      maxRetries: DAILY_MAX_RETRIES,
      maxAttempts: DAILY_MAX_ATTEMPTS,
      hasPlayed: attempt.hasSubmitted
    });
  } catch (error) {
    console.error('Submit daily puzzle error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/daily-puzzle/leaderboard
 * @desc    Get daily puzzle leaderboard
 * @access  Private
 */
router.get('/leaderboard', protect, async (req, res) => {
  try {
    const { date } = req.query;
    const targetDate = date || getTodayDate();

    const leaderboard = await LeaderboardEntry.find({
      type: 'daily_puzzle',
      periodKey: targetDate
    })
      .sort({ score: 1 })
      .limit(100);

    const telegramIds = leaderboard.map(entry => entry.telegramId);
    const telegramIdNumbers = telegramIds
      .map(id => Number(id))
      .filter(id => Number.isFinite(id));

    const users = await User.find({ telegramId: { $in: [...telegramIds, ...telegramIdNumbers] } })
      .select('_id telegramId currentLevel coins');

    const userMap = new Map(users.map(u => [String(u.telegramId), u]));

    const formattedLeaderboard = leaderboard.map((entry, index) => {
      const mappedUser = userMap.get(entry.telegramId);

      return {
        rank: index + 1,
        username: entry.username || 'Unknown',
        timeToSolve: entry.score,
        userId: mappedUser?._id,
        level: mappedUser?.currentLevel || 1,
        coins: mappedUser?.coins || 0
      };
    });

    res.json(formattedLeaderboard);
  } catch (error) {
    console.error('Get leaderboard error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   GET /api/daily-puzzle/stats
 * @desc    Get user's daily puzzle stats
 * @access  Private
 */
router.get('/stats', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    res.json({
      totalPlayed: user.dailyPuzzleStats.totalPlayed,
      totalSolved: user.dailyPuzzleStats.totalSolved,
      currentStreak: user.dailyPuzzleStats.currentStreak,
      bestStreak: user.dailyPuzzleStats.bestStreak,
      winRate: user.dailyPuzzleStats.totalPlayed > 0
        ? ((user.dailyPuzzleStats.totalSolved / user.dailyPuzzleStats.totalPlayed) * 100).toFixed(1)
        : 0
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
