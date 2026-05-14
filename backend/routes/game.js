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
import { recordEarning } from '../utils/earnings.js';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const NORMAL_WIN_REWARD = getNumber(process.env.REWARD_GAME_WIN, 12);
const HINT_PENALTY = getNumber(process.env.REWARD_HINT_PENALTY, 5);
const FIRST_GAME_BONUS_TON = Number(process.env.FIRST_GAME_BONUS_TON || 0.02);
const FIRST_GAME_WITHIN_HOUR_BONUS_TON = Number(process.env.FIRST_GAME_WITHIN_HOUR_BONUS_TON || 0.01);
const FIRST_GAME_WITHIN_HOUR_WINDOW_MS = 60 * 60 * 1000;
const EXISTING_USER_WIN_BONUS_DEFAULT_TON = Number(process.env.EXISTING_USER_WIN_BONUS_TON || 0.05);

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
    const tonBonuses = {
      firstGameTonBonus: 0,
      firstGameWithinHourTonBonus: 0,
      existingUserWinCampaignTonBonus: 0,
      totalTonBonus: 0
    };

    const wasFirstGamePlay = (user.totalGamesPlayed || 0) === 0;
    if (isWin && hintUsed && !solutionAdViewed) {
      coinsDelta = Math.max(0, coinsDelta - HINT_PENALTY);
    }

    user.coins += coinsDelta;

    if (wasFirstGamePlay) {
      if (!user.firstGameTonBonusGrantedAt) {
        const firstBonus = Math.max(0, FIRST_GAME_BONUS_TON);
        if (firstBonus > 0) {
          user.tonBalance = (user.tonBalance || 0) + firstBonus;
          user.firstGameTonBonusGrantedAt = new Date();
          tonBonuses.firstGameTonBonus = firstBonus;
          tonBonuses.totalTonBonus += firstBonus;
        }
      }

      const createdAtTs = user.createdAt ? new Date(user.createdAt).getTime() : 0;
      const isWithinFirstHour = createdAtTs > 0 && (Date.now() - createdAtTs) <= FIRST_GAME_WITHIN_HOUR_WINDOW_MS;
      if (isWithinFirstHour && !user.firstGameFirstHourBonusGrantedAt) {
        const withinHourBonus = Math.max(0, FIRST_GAME_WITHIN_HOUR_BONUS_TON);
        if (withinHourBonus > 0) {
          user.tonBalance = (user.tonBalance || 0) + withinHourBonus;
          user.firstGameFirstHourBonusGrantedAt = new Date();
          tonBonuses.firstGameWithinHourTonBonus = withinHourBonus;
          tonBonuses.totalTonBonus += withinHourBonus;
        }
      }
    }

    if (isWin) {
      const todayKey = getTodayKey();
      if (!user.dailyActiveStats) {
        user.dailyActiveStats = {
          streakDay: 0,
          maxStreakDay: 0,
          lastClaimDate: null,
          lastWinDate: todayKey
        };
      } else {
        user.dailyActiveStats.lastWinDate = todayKey;
      }

      const now = Date.now();
      const campaignAtTs = user.existingUserWinBonusCampaignAt
        ? new Date(user.existingUserWinBonusCampaignAt).getTime()
        : 0;
      const eligibleUntilTs = user.existingUserWinBonusEligibleUntil
        ? new Date(user.existingUserWinBonusEligibleUntil).getTime()
        : 0;
      const alreadyAwarded = Boolean(user.existingUserWinBonusAwardedAt);
      const isCampaignActive = campaignAtTs > 0 && eligibleUntilTs > 0 && now >= campaignAtTs && now <= eligibleUntilTs;

      if (!alreadyAwarded && isCampaignActive) {
        const existingUserWinBonus = Math.max(
          0,
          Number(user.existingUserWinBonusAmountTon ?? EXISTING_USER_WIN_BONUS_DEFAULT_TON)
        );

        if (existingUserWinBonus > 0) {
          user.tonBalance = (user.tonBalance || 0) + existingUserWinBonus;
          user.existingUserWinBonusAwardedAt = new Date();
          tonBonuses.existingUserWinCampaignTonBonus = existingUserWinBonus;
          tonBonuses.totalTonBonus += existingUserWinBonus;
        }
      }
    }

    user.totalGamesPlayed += 1;

    if (isWin) {
      user.totalWins += 1;
      const level = puzzle.level;

      const isFirstTimeCompleted = !user.completedLevels.includes(level);
      if (isFirstTimeCompleted) {
        user.completedLevels.push(level);

        // Check if this is the user's first level (level 1) - trigger referral rewards
        if (level === 1 && user.referredBy) {
          try {
            const referrer = await User.findById(user.referredBy);
            if (referrer) {
              // Find this user's referral entry
              let userRefEntry = null;
              let referralPosition = 0;

              for (let i = 0; i < (referrer.referrals || []).length; i++) {
                if (referrer.referrals[i].userId.toString() === user._id.toString()) {
                  userRefEntry = referrer.referrals[i];
                  referralPosition = i + 1;
                  break;
                }
              }

              if (userRefEntry && !userRefEntry.tonRewardClaimedAt) {
                // Calculate reward based on referral position
                const getRewardAmount = (position) => {
                  if (position === 1) return 0.01;
                  if (position === 2) return 0.02;
                  if (position === 3) return 0.05;
                  return Math.round((Math.random() * 0.02 + 0.01) * 100) / 100;
                };

                const tonReward = getRewardAmount(referralPosition);

                // Award TON to referrer
                referrer.tonBalance = (referrer.tonBalance || 0) + tonReward;
                if (!referrer.referralStats) {
                  referrer.referralStats = { totalReferrals: 0, totalRewards: 0, totalTonEarned: 0, tonPending: 0 };
                }
                referrer.referralStats.totalTonEarned = (referrer.referralStats.totalTonEarned || 0) + tonReward;
                referrer.referralStats.tonPending = (referrer.referralStats.tonPending || 0) + tonReward;

                // Update referral entry
                userRefEntry.firstLevelCompletedAt = new Date();
                userRefEntry.tonRewardClaimedAt = new Date();
                userRefEntry.tonReward = tonReward;

                await referrer.save();
                await recordEarning({
                  user: referrer,
                  currency: 'ton',
                  amount: tonReward,
                  source: 'referral_level_complete',
                  reason: `Referral reward #${referralPosition}`,
                  eventKey: `referral_level_complete:${user._id}`,
                  context: {
                    referredUserId: user._id,
                    referralPosition,
                    level
                  }
                });
              }
            }
          } catch (err) {
            console.warn('Referral reward check failed:', err);
          }
        }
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
      await recordEarning({
        user,
        currency: 'coins',
        amount: coinsDelta,
        source: 'game_win',
        reason: `Level ${puzzle.level} win reward`,
        context: {
          level: puzzle.level,
          puzzleId: puzzle._id
        }
      });
    }
    if (tonBonuses.firstGameTonBonus > 0) {
      await recordEarning({
        user,
        currency: 'ton',
        amount: tonBonuses.firstGameTonBonus,
        source: 'first_game_bonus',
        reason: 'First game TON bonus',
        eventKey: `first_game_bonus:${user._id}`,
        context: { puzzleId: puzzle._id }
      });
    }
    if (tonBonuses.firstGameWithinHourTonBonus > 0) {
      await recordEarning({
        user,
        currency: 'ton',
        amount: tonBonuses.firstGameWithinHourTonBonus,
        source: 'first_hour_bonus',
        reason: 'First-hour win bonus',
        eventKey: `first_hour_bonus:${user._id}`,
        context: { puzzleId: puzzle._id }
      });
    }
    if (tonBonuses.existingUserWinCampaignTonBonus > 0) {
      await recordEarning({
        user,
        currency: 'ton',
        amount: tonBonuses.existingUserWinCampaignTonBonus,
        source: 'win_bonus_campaign',
        reason: 'Win bonus campaign',
        eventKey: `win_bonus_campaign:${user._id}:${user.existingUserWinBonusCampaignAt?.getTime?.() || 'active'}`,
        context: { puzzleId: puzzle._id }
      });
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
      tonBonuses,
      newTonBalance: user.tonBalance || 0,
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
