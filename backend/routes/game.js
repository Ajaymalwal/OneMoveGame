import express from 'express';
import GamePuzzle from '../models/GamePuzzle.js';
import GameStats from '../models/GameStats.js';
import Achievement from '../models/Achievement.js';
import LeaderboardEntry from '../models/LeaderboardEntry.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { checkAchievements, ACHIEVEMENTS } from '../utils/achievements.js';
import { generatePuzzle, applyMove, checkWinCondition, isValidMove } from '../utils/puzzle.js';
import { updateCoinLeaderboards } from '../utils/leaderboardCoins.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const NORMAL_WIN_REWARD = getNumber(process.env.REWARD_GAME_WIN, 12);
const HINT_PENALTY = getNumber(process.env.REWARD_HINT_PENALTY, 5);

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

const getUsername = (user) =>
  user.telegramUsername || user.username || user.telegramFirstName || 'Player';

const getTelegramId = (user) => (user.telegramId ? String(user.telegramId) : null);

const isValidMode = (mode) => ['normal', 'map'].includes(mode);

/**
 * @route   POST /api/game/puzzle
 * @desc    Generate a new puzzle for normal or map mode
 * @access  Private
 */
router.post('/puzzle', protect, async (req, res) => {
  try {
    const { mode = 'normal', level } = req.body;

    if (!isValidMode(mode)) {
      return res.status(400).json({ message: 'Invalid mode' });
    }

    const user = await User.findById(req.user._id);
    const requestedLevel = Number.isInteger(level) ? level : user.currentLevel;

    if (mode === 'map' && requestedLevel > user.currentLevel) {
      return res.status(403).json({ message: 'Level locked' });
    }

    const puzzle = generatePuzzle(requestedLevel);

    const storedPuzzle = await GamePuzzle.create({
      userId: user._id,
      mode,
      level: requestedLevel,
      grid: puzzle.grid,
      target: puzzle.target,
      solution: puzzle.solution
    });

    if (process.env.NODE_ENV === 'development') {
      console.log('🧩 Game puzzle generated', {
        mode,
        level: requestedLevel,
        puzzleId: storedPuzzle._id.toString(),
        solution: puzzle.solution
      });
    }

    res.json({
      puzzleId: storedPuzzle._id,
      mode,
      level: requestedLevel,
      grid: puzzle.grid,
      target: puzzle.target
    });
  } catch (error) {
    console.error('Generate puzzle error:', error);
    res.status(500).json({ message: 'Server error generating puzzle' });
  }
});

/**
 * @route   POST /api/game/submit-move
 * @desc    Submit a move for a puzzle
 * @access  Private
 */
router.post('/submit-move', protect, async (req, res) => {
  try {
    const { puzzleId, mode, move, timeToSolve, hintUsed, solutionAdViewed } = req.body;

    if (!puzzleId || !mode || !move) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    if (!isValidMode(mode)) {
      return res.status(400).json({ message: 'Invalid mode' });
    }

    if (!isValidMove(move)) {
      return res.status(400).json({ message: 'Invalid move format' });
    }

    // Get the puzzle
    const puzzle = await GamePuzzle.findById(puzzleId);
    if (!puzzle) {
      return res.status(404).json({ message: 'Puzzle not found' });
    }

    if (puzzle.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (puzzle.isConsumed) {
      return res.status(400).json({ message: 'Puzzle already played' });
    }

    // Apply move and check win condition
    const newGrid = applyMove(puzzle.grid, move);
    const isWin = checkWinCondition(newGrid, puzzle.target);

    // Mark as consumed
    puzzle.isConsumed = true;
    puzzle.consumedAt = new Date();
    await puzzle.save();

    // Get the user
    const user = await User.findById(req.user._id);
    let coinsDelta = isWin ? NORMAL_WIN_REWARD : 0;
    if (isWin && hintUsed && !solutionAdViewed) {
      coinsDelta = Math.max(0, coinsDelta - HINT_PENALTY);
    }

    user.coins += coinsDelta;
    user.totalGamesPlayed += 1;

    if (isWin) {
      user.totalWins += 1;
      const level = puzzle.level;

      if (!user.completedLevels.includes(level)) {
        user.completedLevels.push(level);
      }

      if (level >= user.currentLevel) {
        user.currentLevel = level + 1;
        user.level = user.currentLevel;
      }
    } else {
      user.totalLosses += 1;
    }

    await user.save();
    if (coinsDelta) {
      await updateCoinLeaderboards(user, coinsDelta);
    }

    // Update game stats
    let stats = await GameStats.findOne({ userId: user._id });

    if (!stats) {
      stats = await GameStats.create({ userId: user._id, levelStats: [] });
    }

    const levelStat = stats.levelStats.find(s => s.level === puzzle.level);
    if (levelStat) {
      levelStat.attempts += 1;
      if (isWin) levelStat.wins += 1;
      else levelStat.losses += 1;
      levelStat.lastPlayed = new Date();
    } else {
      stats.levelStats.push({
        level: puzzle.level,
        attempts: 1,
        wins: isWin ? 1 : 0,
        losses: isWin ? 0 : 1,
        lastPlayed: new Date()
      });
    }

    await stats.save();

    // Update leaderboards on coin delta (not just wins)
    if (coinsDelta > 0) {
      const telegramId = getTelegramId(user);
      if (telegramId) {
        const username = getUsername(user);
        const dailyKey = getPeriodKey('daily');

        await LeaderboardEntry.updateOne(
          { type: 'daily', periodKey: dailyKey, telegramId },
          {
            $setOnInsert: {
              type: 'daily',
              periodKey: dailyKey,
              telegramId,
              username
            },
            $inc: { score: coinsDelta }
          },
          { upsert: true }
        );

        const weeklyKey = getPeriodKey('weekly');
        const weeklyEntry = await LeaderboardEntry.findOne({
          type: 'weekly',
          periodKey: weeklyKey,
          telegramId
        });

        if (weeklyEntry) {
          await LeaderboardEntry.updateOne(
            { _id: weeklyEntry._id },
            { $inc: { score: coinsDelta }, $set: { username } }
          );
        }

        const monthlyKey = getPeriodKey('monthly');
        const monthlyEntry = await LeaderboardEntry.findOne({
          type: 'monthly',
          periodKey: monthlyKey,
          telegramId
        });

        if (monthlyEntry) {
          await LeaderboardEntry.updateOne(
            { _id: monthlyEntry._id },
            { $inc: { score: coinsDelta }, $set: { username } }
          );
        }
      }
    }

    // Check for new achievements
    const { unlocked } = checkAchievements(user);
    const existingAchievements = await Achievement.find({ userId: user._id });
    const alreadyUnlocked = new Set(existingAchievements.map(a => a.achievementId));
    const newAchievements = [];

    for (const achievementId of unlocked) {
      if (!alreadyUnlocked.has(achievementId)) {
        await Achievement.create({ userId: user._id, achievementId });
        const achievement = ACHIEVEMENTS[achievementId.toUpperCase()];
        if (achievement) {
          newAchievements.push({
            id: achievement.id,
            title: achievement.title,
            icon: achievement.icon
          });
        }
      }
    }

    if (process.env.NODE_ENV === 'development') {
      console.log('🎮 Move submitted', {
        userId: user._id.toString(),
        mode,
        level: puzzle.level,
        move,
        won: isWin,
        coinsEarned: coinsDelta
      });
    }

    res.json({
      success: true,
      won: isWin,
      coinsEarned: coinsDelta,
      newCoins: user.coins,
      currentLevel: user.currentLevel,
      completedLevels: user.completedLevels,
      newAchievements
    });
  } catch (error) {
    console.error('Submit move error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
