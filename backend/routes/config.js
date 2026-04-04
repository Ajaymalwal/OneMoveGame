import express from 'express';

const router = express.Router();

const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getDecimal = (value, fallback) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const DEFAULT_STARS_TOPUP_PACKAGES = [
  { id: 'stars_25', stars: 25, title: 'Stars x25', description: 'Top up 25 Telegram Stars' },
  { id: 'stars_60', stars: 60, title: 'Stars x60', description: 'Top up 60 Telegram Stars' },
  { id: 'stars_120', stars: 120, title: 'Stars x120', description: 'Top up 120 Telegram Stars' }
];

const parseStarsTopupPackages = () => {
  const raw = process.env.TELEGRAM_STARS_TOPUP_PACKAGES;
  if (!raw) return DEFAULT_STARS_TOPUP_PACKAGES;

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_STARS_TOPUP_PACKAGES;

    const normalized = parsed
      .map((entry, index) => {
        const stars = getNumber(entry?.stars, 0);
        if (stars < 1) return null;
        const id = String(entry?.id || `stars_${stars}_${index + 1}`).trim();
        if (!id) return null;
        return {
          id,
          stars,
          title: String(entry?.title || `Stars x${stars}`).trim(),
          description: String(entry?.description || `Top up ${stars} Telegram Stars`).trim()
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.stars - b.stars);

    return normalized.length ? normalized : DEFAULT_STARS_TOPUP_PACKAGES;
  } catch {
    return DEFAULT_STARS_TOPUP_PACKAGES;
  }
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
      referralReferredTonMin: getDecimal(process.env.REFERRAL_REFERRED_TON_MIN, 0.01),
      referralReferredTonMax: getDecimal(process.env.REFERRAL_REFERRED_TON_MAX, 0.04),
      referralReferrerTonFirst: 0.01,
      referralReferrerTonSecond: 0.02,
      referralReferrerTonThird: 0.05,
      referralReferrerTonFourthPlusMin: 0.01,
      referralReferrerTonFourthPlusMax: 0.03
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
    },
    economy: {
      version: 1,
      currency: {
        coins: { decimals: 0 },
        stars: { decimals: 0 },
        ton: { decimals: 3 }
      },
      exchange: {
        starsPerTon: getNumber(process.env.ECONOMY_STARS_PER_TON, 100),
        coinsPerStar: getNumber(process.env.ECONOMY_COINS_PER_STAR, 130),
        coinsPerTon: getNumber(process.env.ECONOMY_COINS_PER_TON, 13000)
      },
      paymentPolicy: {
        defaultPriority: ['coins', 'stars', 'ton'],
        allowFallback: true,
        showAdAlternativeWhenAvailable: true,
        starsFallbackRequiresExplicitSelection: true
      },
      starsTopup: {
        provider: 'telegram',
        currency: 'XTR',
        topupRequiredForSpending: true,
        packages: parseStarsTopupPackages()
      },
      items: [
        {
          id: 'daily_retry_extra_attempt',
          category: 'daily_puzzle',
          title: 'Daily Retry +1',
          limits: { perDay: 6 },
          pricing: { coins: 25, stars: 1, ton: 0.003, ads: { views: 1, enabled: true } },
          escalation: { enabled: true, multiplierPerRepeat: 1.2, maxMultiplier: 2.5 }
        },
        {
          id: 'main_show_solution',
          category: 'main_game',
          title: 'Show Solution',
          limits: { perDay: 3 },
          pricing: { coins: 80, stars: 4, ton: 0.01, ads: { views: 2, enabled: true } },
          escalation: { enabled: true, multiplierPerRepeat: 1.35, maxMultiplier: 3 }
        },
        {
          id: 'main_hint_t1',
          category: 'main_game',
          title: 'Hint I',
          limits: { perDay: 20 },
          pricing: { coins: 20, stars: 1, ton: 0.002, ads: { views: 1, enabled: true } },
          escalation: { enabled: false }
        },
        {
          id: 'main_hint_t2',
          category: 'main_game',
          title: 'Hint II',
          limits: { perDay: 20 },
          pricing: { coins: 40, stars: 2, ton: 0.004, ads: { views: 1, enabled: true } },
          escalation: { enabled: false }
        },
        {
          id: 'main_hint_t3',
          category: 'main_game',
          title: 'Hint III',
          limits: { perDay: 20 },
          pricing: { coins: 70, stars: 4, ton: 0.008, ads: { views: 0, enabled: false } },
          escalation: { enabled: false }
        },
        {
          id: 'store_ticket_x1',
          category: 'store',
          title: 'Ticket x1',
          limits: { perDay: 20 },
          pricing: { coins: 100, stars: 1, ton: 0.01, ads: { views: 0, enabled: false } },
          escalation: { enabled: false }
        },
        {
          id: 'store_ticket_x3',
          category: 'store',
          title: 'Ticket x3',
          limits: { perDay: 20 },
          pricing: { coins: 280, stars: 3, ton: 0.03, ads: { views: 0, enabled: false } },
          escalation: { enabled: false }
        },
        {
          id: 'store_boost_2x_30m',
          category: 'store',
          title: '2x Coins (30m)',
          limits: { perDay: 2 },
          pricing: { coins: 220, stars: 2, ton: 0.02, ads: { views: 0, enabled: false } },
          escalation: { enabled: false }
        },
        {
          id: 'store_boost_2x_2h',
          category: 'store',
          title: '2x Coins (2h)',
          limits: { perDay: 2 },
          pricing: { coins: 600, stars: 5, ton: 0.05, ads: { views: 0, enabled: false } },
          escalation: { enabled: false }
        }
      ]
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
        rank1Ton: getNumber(process.env.WEEKLY_RANK1_TON, 1),
        rank2to5Coins: getNumber(process.env.WEEKLY_RANK2_5_COINS, 200)
      }
    },
    monthly: {
      minLevel: getNumber(process.env.MONTHLY_LEADERBOARD_MIN_LEVEL, 7),
      entryTickets: getNumber(process.env.MONTHLY_ENTRY_TICKETS, 5),
      rewards: {
        rank1Ton: getNumber(process.env.MONTHLY_RANK1_TON, 5),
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
