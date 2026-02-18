// Achievement Definitions
export const ACHIEVEMENTS = {
  // First Time Achievements
  FIRST_WIN: {
    id: 'first_win',
    title: 'First Victory',
    description: 'Win your first puzzle',
    icon: '🎯',
    category: 'milestone',
    checkProgress: (user) => user.totalWins >= 1,
    getProgress: (user) => Math.min(user.totalWins, 1),
    maxProgress: 1
  },
  
  FIRST_DAILY: {
    id: 'first_daily',
    title: 'Daily Starter',
    description: 'Complete your first daily puzzle',
    icon: '📅',
    category: 'milestone',
    checkProgress: (user) => user.dailyPuzzleStats?.totalSolved >= 1,
    getProgress: (user) => Math.min(user.dailyPuzzleStats?.totalSolved || 0, 1),
    maxProgress: 1
  },

  // Streak Achievements
  STREAK_3: {
    id: 'streak_3',
    title: 'Getting Hot',
    description: 'Achieve a 3-day streak',
    icon: '🔥',
    category: 'streak',
    checkProgress: (user) => user.dailyPuzzleStats?.bestStreak >= 3,
    getProgress: (user) => Math.min(user.dailyPuzzleStats?.bestStreak || 0, 3),
    maxProgress: 3
  },

  STREAK_7: {
    id: 'streak_7',
    title: 'Weekly Warrior',
    description: 'Achieve a 7-day streak',
    icon: '🔥',
    category: 'streak',
    checkProgress: (user) => user.dailyPuzzleStats?.bestStreak >= 7,
    getProgress: (user) => Math.min(user.dailyPuzzleStats?.bestStreak || 0, 7),
    maxProgress: 7
  },

  STREAK_30: {
    id: 'streak_30',
    title: 'Monthly Master',
    description: 'Achieve a 30-day streak',
    icon: '🔥',
    category: 'streak',
    checkProgress: (user) => user.dailyPuzzleStats?.bestStreak >= 30,
    getProgress: (user) => Math.min(user.dailyPuzzleStats?.bestStreak || 0, 30),
    maxProgress: 30
  },

  // Level Achievements
  LEVEL_10: {
    id: 'level_10',
    title: 'Rising Star',
    description: 'Reach level 10',
    icon: '⭐',
    category: 'level',
    checkProgress: (user) => user.currentLevel >= 10,
    getProgress: (user) => Math.min(user.currentLevel || 0, 10),
    maxProgress: 10
  },

  LEVEL_25: {
    id: 'level_25',
    title: 'Pro Player',
    description: 'Reach level 25',
    icon: '💫',
    category: 'level',
    checkProgress: (user) => user.currentLevel >= 25,
    getProgress: (user) => Math.min(user.currentLevel || 0, 25),
    maxProgress: 25
  },

  LEVEL_50: {
    id: 'level_50',
    title: 'Champion',
    description: 'Reach level 50',
    icon: '👑',
    category: 'level',
    checkProgress: (user) => user.currentLevel >= 50,
    getProgress: (user) => Math.min(user.currentLevel || 0, 50),
    maxProgress: 50
  },

  LEVEL_100: {
    id: 'level_100',
    title: 'Legend',
    description: 'Reach level 100',
    icon: '🏆',
    category: 'level',
    checkProgress: (user) => user.currentLevel >= 100,
    getProgress: (user) => Math.min(user.currentLevel || 0, 100),
    maxProgress: 100
  },

  // Win Count Achievements
  WINS_10: {
    id: 'wins_10',
    title: 'Skilled Solver',
    description: 'Win 10 puzzles',
    icon: '🎲',
    category: 'wins',
    checkProgress: (user) => user.totalWins >= 10,
    getProgress: (user) => Math.min(user.totalWins || 0, 10),
    maxProgress: 10
  },

  WINS_50: {
    id: 'wins_50',
    title: 'Puzzle Master',
    description: 'Win 50 puzzles',
    icon: '🧩',
    category: 'wins',
    checkProgress: (user) => user.totalWins >= 50,
    getProgress: (user) => Math.min(user.totalWins || 0, 50),
    maxProgress: 50
  },

  WINS_100: {
    id: 'wins_100',
    title: 'Century Club',
    description: 'Win 100 puzzles',
    icon: '💯',
    category: 'wins',
    checkProgress: (user) => user.totalWins >= 100,
    getProgress: (user) => Math.min(user.totalWins || 0, 100),
    maxProgress: 100
  },

  WINS_500: {
    id: 'wins_500',
    title: 'Unstoppable',
    description: 'Win 500 puzzles',
    icon: '🚀',
    category: 'wins',
    checkProgress: (user) => user.totalWins >= 500,
    getProgress: (user) => Math.min(user.totalWins || 0, 500),
    maxProgress: 500
  },

  // Coin Achievements
  COINS_1000: {
    id: 'coins_1000',
    title: 'Coin Collector',
    description: 'Earn 1,000 coins total',
    icon: '🪙',
    category: 'coins',
    checkProgress: (user) => user.coins >= 1000,
    getProgress: (user) => Math.min(user.coins || 0, 1000),
    maxProgress: 1000
  },

  COINS_5000: {
    id: 'coins_5000',
    title: 'Coin Master',
    description: 'Earn 5,000 coins total',
    icon: '💰',
    category: 'coins',
    checkProgress: (user) => user.coins >= 5000,
    getProgress: (user) => Math.min(user.coins || 0, 5000),
    maxProgress: 5000
  },

  COINS_10000: {
    id: 'coins_10000',
    title: 'Treasure Hunter',
    description: 'Earn 10,000 coins total',
    icon: '💎',
    category: 'coins',
    checkProgress: (user) => user.coins >= 10000,
    getProgress: (user) => Math.min(user.coins || 0, 10000),
    maxProgress: 10000
  },

  // Win Rate Achievements
  WINRATE_75: {
    id: 'winrate_75',
    title: 'Consistent Winner',
    description: '75% win rate (min 20 games)',
    icon: '📈',
    category: 'winrate',
    checkProgress: (user) => {
      if (user.totalGamesPlayed < 20) return false;
      const winRate = (user.totalWins / user.totalGamesPlayed) * 100;
      return winRate >= 75;
    },
    getProgress: (user) => {
      if (user.totalGamesPlayed < 20) return 0;
      return Math.min(((user.totalWins / user.totalGamesPlayed) * 100), 75);
    },
    maxProgress: 75
  },

  WINRATE_90: {
    id: 'winrate_90',
    title: 'Elite Performer',
    description: '90% win rate (min 50 games)',
    icon: '🌟',
    category: 'winrate',
    checkProgress: (user) => {
      if (user.totalGamesPlayed < 50) return false;
      const winRate = (user.totalWins / user.totalGamesPlayed) * 100;
      return winRate >= 90;
    },
    getProgress: (user) => {
      if (user.totalGamesPlayed < 50) return 0;
      return Math.min(((user.totalWins / user.totalGamesPlayed) * 100), 90);
    },
    maxProgress: 90
  },

  // Special Achievements
  PERFECT_WEEK: {
    id: 'perfect_week',
    title: 'Perfect Week',
    description: 'Solve daily puzzle 7 days in a row',
    icon: '✨',
    category: 'special',
    checkProgress: (user) => user.dailyPuzzleStats?.currentStreak >= 7,
    getProgress: (user) => Math.min(user.dailyPuzzleStats?.currentStreak || 0, 7),
    maxProgress: 7
  },

  EARLY_BIRD: {
    id: 'early_bird',
    title: 'Early Bird',
    description: 'Complete 10 puzzles before noon',
    icon: '🌅',
    category: 'special',
    checkProgress: (user, achievements) => {
      const earlyCompletions = achievements?.earlyCompletions || 0;
      return earlyCompletions >= 10;
    },
    getProgress: (user, achievements) => {
      return Math.min(achievements?.earlyCompletions || 0, 10);
    },
    maxProgress: 10
  },

  NIGHT_OWL: {
    id: 'night_owl',
    title: 'Night Owl',
    description: 'Complete 10 puzzles after midnight',
    icon: '🦉',
    category: 'special',
    checkProgress: (user, achievements) => {
      const nightCompletions = achievements?.nightCompletions || 0;
      return nightCompletions >= 10;
    },
    getProgress: (user, achievements) => {
      return Math.min(achievements?.nightCompletions || 0, 10);
    },
    maxProgress: 10
  },

  SPEED_DEMON: {
    id: 'speed_demon',
    title: 'Speed Demon',
    description: 'Complete a puzzle in under 3 seconds',
    icon: '⚡',
    category: 'special',
    checkProgress: (user, achievements) => {
      return achievements?.fastestSolve && achievements.fastestSolve < 3000;
    },
    getProgress: (user, achievements) => {
      if (!achievements?.fastestSolve) return 0;
      return achievements.fastestSolve < 3000 ? 1 : 0;
    },
    maxProgress: 1
  },

  SOCIAL_BUTTERFLY: {
    id: 'social_butterfly',
    title: 'Social Butterfly',
    description: 'Refer 5 friends',
    icon: '🦋',
    category: 'social',
    checkProgress: (user) => user.referralStats?.totalReferrals >= 5,
    getProgress: (user) => Math.min(user.referralStats?.totalReferrals || 0, 5),
    maxProgress: 5
  },

  TICKET_COLLECTOR: {
    id: 'ticket_collector',
    title: 'Ticket Collector',
    description: 'Earn 10 tickets',
    icon: '🎟️',
    category: 'economy',
    checkProgress: (user) => user.tickets >= 10,
    getProgress: (user) => Math.min(user.tickets || 0, 10),
    maxProgress: 10
  },

  STAR_GAZER: {
    id: 'star_gazer',
    title: 'TON Starter',
    description: 'Earn your first TON reward',
    icon: '⭐',
    category: 'economy',
    checkProgress: (user) => (user.tonBalance || 0) >= 1,
    getProgress: (user) => Math.min(user.tonBalance || 0, 1),
    maxProgress: 1
  },

  LEADERBOARD_CHAMPION: {
    id: 'leaderboard_champion',
    title: 'Leaderboard Champion',
    description: 'Reach top 10 in daily leaderboard',
    icon: '🥇',
    category: 'competitive',
    checkProgress: (user, achievements) => {
      return achievements?.bestDailyRank && achievements.bestDailyRank <= 10;
    },
    getProgress: (user, achievements) => {
      if (!achievements?.bestDailyRank) return 0;
      return achievements.bestDailyRank <= 10 ? 1 : 0;
    },
    maxProgress: 1
  }
};

export const getAllAchievements = () => {
  return Object.values(ACHIEVEMENTS);
};

export const getAchievementById = (id) => {
  return Object.values(ACHIEVEMENTS).find(a => a.id === id);
};

export const checkAchievements = (user, existingAchievements = {}) => {
  const unlocked = [];
  const progress = {};

  Object.values(ACHIEVEMENTS).forEach(achievement => {
    const currentProgress = achievement.getProgress(user, existingAchievements);
    progress[achievement.id] = {
      current: currentProgress,
      max: achievement.maxProgress,
      percentage: (currentProgress / achievement.maxProgress) * 100
    };

    if (achievement.checkProgress(user, existingAchievements)) {
      unlocked.push(achievement.id);
    }
  });

  return { unlocked, progress };
};
