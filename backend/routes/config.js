import express from 'express';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * @route   GET /api/config/gameplay
 * @desc    Get gameplay and monetization configuration
 * @access  Public
 */
router.get('/gameplay', (req, res) => {
  const config = {
    rewards: {
      puzzleWinCoins: getNumber(process.env.REWARD_PUZZLE_WIN, 50),
      gameWinCoins: getNumber(process.env.REWARD_GAME_WIN, 12),
      adTaskRewardCoins: getNumber(process.env.REWARD_AD_TASK, 10),
      referralReferrerCoins: getNumber(process.env.REWARD_REFERRER, 50),
      referralReferredCoins: getNumber(process.env.REWARD_REFERRED, 20)
    },
    limits: {
      puzzleRetryLimit: getNumber(process.env.PUZZLE_RETRY_LIMIT, 3),
      adTaskDailyLimit: getNumber(process.env.AD_TASK_DAILY_LIMIT, 5)
    },
    timers: {
      gameTimeLimitSeconds: getNumber(process.env.GAME_TIME_LIMIT_SECONDS, 60),
      retryWaitSeconds: getNumber(process.env.RETRY_WAIT_SECONDS, 6)
    },
    costs: {
      retrySkipCoinCost: getNumber(process.env.RETRY_SKIP_COIN_COST, 10)
    }
  };

  res.json(config);
});

/**
 * @route   GET /api/config/leaderboards
 * @desc    Get leaderboard configuration (public)
 * @access  Public
 */
router.get('/leaderboards', (req, res) => {
  const config = {
    daily: {
      minLevel: getNumber(process.env.DAILY_LEADERBOARD_MIN_LEVEL, 3),
      rewards: {
        top1Coins: getNumber(process.env.DAILY_REWARD_TOP1_COINS, 120),
        top1Tickets: 2,
        top3Coins: getNumber(process.env.DAILY_REWARD_TOP3_COINS, 75),
        top3Tickets: 1,
        top10Coins: getNumber(process.env.DAILY_REWARD_TOP10_COINS, 40)
      }
    },
    weekly: {
      minLevel: getNumber(process.env.WEEKLY_LEADERBOARD_MIN_LEVEL, 5),
      entryTickets: getNumber(process.env.WEEKLY_ENTRY_TICKETS, 2),
      rewards: {
        rank1Ton: getNumber(
          process.env.WEEKLY_RANK1_TON,
          getNumber(process.env.WEEKLY_RANK1_STARS, 100)
        ),
        rank2to5Coins: getNumber(process.env.WEEKLY_RANK2_5_COINS, 200)
      }
    },
    monthly: {
      minLevel: getNumber(process.env.MONTHLY_LEADERBOARD_MIN_LEVEL, 7),
      entryTickets: getNumber(process.env.MONTHLY_ENTRY_TICKETS, 5),
      rewards: {
        rank1Ton: getNumber(
          process.env.MONTHLY_RANK1_TON,
          getNumber(process.env.MONTHLY_RANK1_STARS, 500)
        ),
        rank2to3Coins: getNumber(process.env.MONTHLY_RANK2_3_COINS, 400)
      }
    },
    antiAbuse: {
      minAccountAgeDays: getNumber(process.env.LEADERBOARD_MIN_ACCOUNT_AGE_DAYS, 3),
      maxTonPerMonth: getNumber(
        process.env.MAX_TON_PER_USER_PER_MONTH,
        getNumber(process.env.MAX_STARS_PER_USER_PER_MONTH, 500)
      )
    }
  };

  res.json(config);
});

/**
 * @route   GET /api/config/leaderboards/eligibility
 * @desc    Get leaderboard eligibility configuration
 * @access  Public
 */
router.get('/leaderboards/eligibility', (req, res) => {
  const config = {
    minLevels: {
      daily: getNumber(process.env.DAILY_LEADERBOARD_MIN_LEVEL, 3),
      weekly: getNumber(process.env.WEEKLY_LEADERBOARD_MIN_LEVEL, 5),
      monthly: getNumber(process.env.MONTHLY_LEADERBOARD_MIN_LEVEL, 7)
    },
    entryTickets: {
      weekly: getNumber(process.env.WEEKLY_ENTRY_TICKETS, 2),
      monthly: getNumber(process.env.MONTHLY_ENTRY_TICKETS, 5)
    },
    accountAgeDaysRequired: getNumber(process.env.LEADERBOARD_MIN_ACCOUNT_AGE_DAYS, 3)
  };

  res.json(config);
});

export default router;
