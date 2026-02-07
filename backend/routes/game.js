import express from 'express';
import GamePuzzle from '../models/GamePuzzle.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { generatePuzzle, applyMove, checkWinCondition, isValidMove } from '../utils/puzzle.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const NORMAL_WIN_REWARD = getNumber(process.env.REWARD_GAME_WIN, 12);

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
    const { puzzleId, mode, move, timeToSolve } = req.body;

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
    const coinsDelta = isWin ? NORMAL_WIN_REWARD : 0;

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
      completedLevels: user.completedLevels
    });
  } catch (error) {
    console.error('Submit move error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
