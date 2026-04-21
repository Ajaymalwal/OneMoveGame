/**
 * Local Persistence Service
 * Manages caching of non-sensitive game data locally
 * to reduce server calls and improve performance
 */

const STORAGE_KEYS = {
  USER: 'user',
  USER_SESSION: 'user_session',
  TOKEN: 'token',
  AUTH_TELEGRAM_ID: 'authTelegramId',
  GAME_STATE: 'gameState',
  PUZZLE_CACHE: 'puzzleCache',
  LEADERBOARD_CACHE: 'leaderboardCache',
  DAILY_PUZZLE_CACHE: 'dailyPuzzleCache',
  OFFLINE_GAME_COMPLETIONS: 'offlineGameCompletions',
  LOCAL_GAME_STATS: 'localGameStats',
  PENDING_DAILY_COINS: 'pendingDailyCoins',
  CACHE_TIMESTAMP: 'cacheTimestamp'
};

const ACCOUNT_SCOPED_KEYS = [
  STORAGE_KEYS.GAME_STATE,
  STORAGE_KEYS.PUZZLE_CACHE,
  STORAGE_KEYS.LEADERBOARD_CACHE,
  STORAGE_KEYS.DAILY_PUZZLE_CACHE,
  STORAGE_KEYS.OFFLINE_GAME_COMPLETIONS,
  STORAGE_KEYS.LOCAL_GAME_STATS,
  STORAGE_KEYS.PENDING_DAILY_COINS,
  'dailyPuzzleStatus',
  'dailyPuzzleScreenCacheV1',
  'leaderboardTabCacheV1',
  'tasksScreenCacheV1',
  'storePendingStarsTopupV1',
  'retryCooldownByLevel'
];

const CACHE_DURATION = {
  USER: 24 * 60 * 60 * 1000, // 24 hours
  PUZZLE: 7 * 24 * 60 * 60 * 1000, // 7 days
  LEADERBOARD: 60 * 60 * 1000, // 1 hour
  DAILY_PUZZLE: 24 * 60 * 60 * 1000, // 24 hours
  GAME_STATE: 60 * 60 * 1000 // 1 hour
};

const normalizeTelegramId = (telegramId) => {
  if (telegramId === null || telegramId === undefined || telegramId === '') {
    return null;
  }

  return String(telegramId);
};

export const getStoredAuthTelegramId = () => {
  try {
    return normalizeTelegramId(localStorage.getItem(STORAGE_KEYS.AUTH_TELEGRAM_ID));
  } catch (error) {
    console.error('Error reading auth telegram ID:', error);
  }
  return null;
};

export const getAuthToken = () => {
  try {
    return localStorage.getItem(STORAGE_KEYS.TOKEN);
  } catch (error) {
    console.error('Error reading auth token:', error);
  }
  return null;
};

export const getScopedStorageKey = (baseKey, telegramId = getStoredAuthTelegramId()) => {
  const normalizedTelegramId = normalizeTelegramId(telegramId);
  return normalizedTelegramId ? `${baseKey}::${normalizedTelegramId}` : baseKey;
};

const removeMatchingStorageKeys = (storage, matcher) => {
  try {
    const keys = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && matcher(key)) {
        keys.push(key);
      }
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch (error) {
    console.error('Error removing matching storage keys:', error);
  }
};

export const clearScopedAccountCache = () => {
  const matchesAccountScopedKey = (key) =>
    ACCOUNT_SCOPED_KEYS.some((baseKey) => key === baseKey || key.startsWith(`${baseKey}::`));

  removeMatchingStorageKeys(localStorage, matchesAccountScopedKey);
};

export const clearAuthSession = () => {
  try {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem(STORAGE_KEYS.AUTH_TELEGRAM_ID);
    sessionStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    clearScopedAccountCache();
  } catch (error) {
    console.error('Error clearing auth session:', error);
  }
};

export const resetClientSessionForTelegramAccount = (telegramId) => {
  const normalizedTelegramId = normalizeTelegramId(telegramId);

  if (!normalizedTelegramId) {
    return false;
  }

  const storedTelegramId = getStoredAuthTelegramId();
  const cachedUser = getCachedUserData();
  const cachedTelegramId = normalizeTelegramId(cachedUser?.telegramId);

  const shouldReset =
    (storedTelegramId && storedTelegramId !== normalizedTelegramId) ||
    (!storedTelegramId && cachedTelegramId && cachedTelegramId !== normalizedTelegramId);

  if (shouldReset) {
    clearAuthSession();
    return true;
  }

  return false;
};

export const persistAuthSession = (token, userData) => {
  const nextTelegramId = normalizeTelegramId(userData?.telegramId);
  const storedTelegramId = getStoredAuthTelegramId();

  if (storedTelegramId && nextTelegramId && storedTelegramId !== nextTelegramId) {
    clearAuthSession();
  }

  try {
    if (token) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, token);
    } else {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
    }

    if (nextTelegramId) {
      localStorage.setItem(STORAGE_KEYS.AUTH_TELEGRAM_ID, nextTelegramId);
    } else {
      localStorage.removeItem(STORAGE_KEYS.AUTH_TELEGRAM_ID);
    }
  } catch (error) {
    console.error('Error persisting auth session:', error);
  }

  if (userData) {
    saveUserData(userData);
    saveUserSession(userData);
  } else {
    try {
      localStorage.removeItem(STORAGE_KEYS.USER);
      sessionStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    } catch (error) {
      console.error('Error clearing persisted user data:', error);
    }
  }
};

/**
 * Save user data to localStorage
 * Only saves non-sensitive minimal data
 */
export const saveUserData = (userData) => {
  try {
    const minimal = {
      _id: userData._id,
      telegramId: userData.telegramId,
      telegramUsername: userData.telegramUsername,
      telegramFirstName: userData.telegramFirstName,
      telegramPhotoUrl: userData.telegramPhotoUrl,
      username: userData.username,
      coins: userData.coins,
      tickets: userData.tickets,
      stars: userData.stars,
      tonBalance: userData.tonBalance,
      tonPending: userData.tonPending,
      tonWalletAddress: userData.tonWalletAddress,
      currentLevel: userData.currentLevel,
      completedLevels: userData.completedLevels,
      onboardingCompleted: userData.onboardingCompleted,
      dailyPuzzleStats: userData.dailyPuzzleStats,
      savedAt: Date.now()
    };
    
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(minimal));
  } catch (error) {
    console.error('Error saving user data:', error);
  }
};

/**
 * Get cached user data from localStorage
 */
export const getCachedUserData = () => {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.USER);
    if (data) {
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error retrieving cached user data:', error);
  }
  return null;
};

/**
 * Save user session data to sessionStorage (temporary, cleared on tab close)
 */
export const saveUserSession = (userData) => {
  try {
    sessionStorage.setItem(STORAGE_KEYS.USER_SESSION, JSON.stringify(userData));
  } catch (error) {
    console.error('Error saving user session:', error);
  }
};

/**
 * Get user session data from sessionStorage
 */
export const getUserSession = () => {
  try {
    const data = sessionStorage.getItem(STORAGE_KEYS.USER_SESSION);
    if (data) {
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error retrieving user session:', error);
  }
  return null;
};

/**
 * Cache game state locally
 */
export const cacheGameState = (gameState) => {
  try {
    const cacheData = {
      data: gameState,
      timestamp: Date.now()
    };
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.GAME_STATE), JSON.stringify(cacheData));
  } catch (error) {
    console.error('Error caching game state:', error);
  }
};

/**
 * Get cached game state
 */
export const getCachedGameState = () => {
  try {
    const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.GAME_STATE));
    if (data) {
      const cacheData = JSON.parse(data);
      // Check if cache is still valid
      if (Date.now() - cacheData.timestamp < CACHE_DURATION.GAME_STATE) {
        return cacheData.data;
      }
    }
  } catch (error) {
    console.error('Error retrieving cached game state:', error);
  }
  return null;
};

/**
 * Cache puzzles by level
 */
export const cachePuzzle = (level, puzzle) => {
  try {
    let cache = {};
    const storageKey = getScopedStorageKey(STORAGE_KEYS.PUZZLE_CACHE);
    const existing = localStorage.getItem(storageKey);
    
    if (existing) {
      const parsed = JSON.parse(existing);
      cache = parsed.data || {};
    }
    
    cache[level] = puzzle;
    
    const cacheData = {
      data: cache,
      timestamp: Date.now()
    };
    
    localStorage.setItem(storageKey, JSON.stringify(cacheData));
  } catch (error) {
    console.error('Error caching puzzle:', error);
  }
};

/**
 * Get cached puzzle
 */
export const getCachedPuzzle = (level) => {
  try {
    const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.PUZZLE_CACHE));
    if (data) {
      const cacheData = JSON.parse(data);
      
      // Check if cache is still valid
      if (Date.now() - cacheData.timestamp < CACHE_DURATION.PUZZLE) {
        return cacheData.data[level];
      }
    }
  } catch (error) {
    console.error('Error retrieving cached puzzle:', error);
  }
  return null;
};

/**
 * Cache leaderboard data
 */
export const cacheLeaderboard = (date, leaderboard) => {
  try {
    const cacheData = {
      data: leaderboard,
      date: date,
      timestamp: Date.now()
    };
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.LEADERBOARD_CACHE), JSON.stringify(cacheData));
  } catch (error) {
    console.error('Error caching leaderboard:', error);
  }
};

/**
 * Get cached leaderboard
 */
export const getCachedLeaderboard = (date) => {
  try {
    const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.LEADERBOARD_CACHE));
    if (data) {
      const cacheData = JSON.parse(data);
      
      // Check if cache is for the same date and still valid
      if (cacheData.date === date && 
          Date.now() - cacheData.timestamp < CACHE_DURATION.LEADERBOARD) {
        return cacheData.data;
      }
    }
  } catch (error) {
    console.error('Error retrieving cached leaderboard:', error);
  }
  return null;
};

/**
 * Cache daily puzzle data
 */
export const cacheDailyPuzzle = (puzzle) => {
  try {
    const cacheData = {
      data: puzzle,
      date: new Date().toISOString().split('T')[0],
      timestamp: Date.now()
    };
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.DAILY_PUZZLE_CACHE), JSON.stringify(cacheData));
  } catch (error) {
    console.error('Error caching daily puzzle:', error);
  }
};

/**
 * Get cached daily puzzle (only if it's for today)
 */
export const getCachedDailyPuzzle = () => {
  try {
    const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.DAILY_PUZZLE_CACHE));
    if (data) {
      const cacheData = JSON.parse(data);
      const today = new Date().toISOString().split('T')[0];
      
      // Check if cache is for today and still valid
      if (cacheData.date === today && 
          Date.now() - cacheData.timestamp < CACHE_DURATION.DAILY_PUZZLE) {
        return cacheData.data;
      }
    }
  } catch (error) {
    console.error('Error retrieving cached daily puzzle:', error);
  }
  return null;
};

/**
 * Update cached user stats
 * Used when user gains coins or completes levels
 */
export const updateCachedUserStats = (updates) => {
  try {
    const userData = getCachedUserData();
    if (userData) {
      const updated = {
        ...userData,
        ...updates,
        savedAt: Date.now()
      };
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updated));
      return updated;
    }
  } catch (error) {
    console.error('Error updating cached user stats:', error);
  }
  return null;
};

/**
 * Clear all cached data
 */
export const clearAllCache = () => {
  try {
    const keysToKeep = [STORAGE_KEYS.TOKEN, STORAGE_KEYS.USER, STORAGE_KEYS.AUTH_TELEGRAM_ID];
    
    for (const key of Object.values(STORAGE_KEYS)) {
      if (!keysToKeep.includes(key)) {
        localStorage.removeItem(key);
      }
    }
  } catch (error) {
    console.error('Error clearing cache:', error);
  }
};

/**
 * Clear all stored data (logout)
 */
export const clearAllStorage = () => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch (error) {
    console.error('Error clearing all storage:', error);
  }
};

/**
 * Get cache statistics for debugging
 */
export const getCacheStats = () => {
  try {
    const stats = {};
    
    for (const [key, storageKey] of Object.entries(STORAGE_KEYS)) {
      const data = localStorage.getItem(storageKey);
      if (data) {
        stats[key] = {
          size: new Blob([data]).size,
          stored: true
        };
      }
    }
    
    return stats;
  } catch (error) {
    console.error('Error getting cache stats:', error);
    return {};
  }
};

/**
 * Queue offline game completions for later sync
 */
export const queueOfflineGameCompletion = (payload) => {
  try {
    const storageKey = getScopedStorageKey(STORAGE_KEYS.OFFLINE_GAME_COMPLETIONS);
    const existing = localStorage.getItem(storageKey);
    const queue = existing ? JSON.parse(existing) : [];
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      createdAt: Date.now(),
      payload
    };
    queue.push(entry);
    localStorage.setItem(storageKey, JSON.stringify(queue));
    return entry;
  } catch (error) {
    console.error('Error queueing offline game completion:', error);
  }
  return null;
};

/**
 * Get queued offline game completions
 */
export const getOfflineGameCompletions = () => {
  try {
    const existing = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.OFFLINE_GAME_COMPLETIONS));
    return existing ? JSON.parse(existing) : [];
  } catch (error) {
    console.error('Error reading offline game completions:', error);
  }
  return [];
};

/**
 * Remove a queued offline game completion
 */
export const removeOfflineGameCompletion = (id) => {
  try {
    const storageKey = getScopedStorageKey(STORAGE_KEYS.OFFLINE_GAME_COMPLETIONS);
    const existing = localStorage.getItem(storageKey);
    const queue = existing ? JSON.parse(existing) : [];
    const nextQueue = queue.filter(entry => entry.id !== id);
    localStorage.setItem(storageKey, JSON.stringify(nextQueue));
  } catch (error) {
    console.error('Error removing offline game completion:', error);
  }
};

const getUtcDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

export const getLocalGameStats = () => {
  try {
    const existing = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.LOCAL_GAME_STATS));
    return existing ? JSON.parse(existing) : { totalGames: 0, wins: 0 };
  } catch (error) {
    console.error('Error reading local game stats:', error);
  }
  return { totalGames: 0, wins: 0 };
};

export const updateLocalGameStats = ({ gamesDelta = 0, winsDelta = 0 } = {}) => {
  try {
    const current = getLocalGameStats();
    const next = {
      totalGames: Math.max(0, (current.totalGames || 0) + gamesDelta),
      wins: Math.max(0, (current.wins || 0) + winsDelta)
    };
    localStorage.setItem(getScopedStorageKey(STORAGE_KEYS.LOCAL_GAME_STATS), JSON.stringify(next));
    return next;
  } catch (error) {
    console.error('Error updating local game stats:', error);
  }
  return null;
};

export const getPendingDailyCoins = (dateKey = getUtcDateKey()) => {
  try {
    const existing = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.PENDING_DAILY_COINS));
    const map = existing ? JSON.parse(existing) : {};
    return Math.max(0, Number(map[dateKey] || 0));
  } catch (error) {
    console.error('Error reading pending daily coins:', error);
  }
  return 0;
};

export const incrementPendingDailyCoins = (dateKey = getUtcDateKey()) => {
  try {
    const storageKey = getScopedStorageKey(STORAGE_KEYS.PENDING_DAILY_COINS);
    const existing = localStorage.getItem(storageKey);
    const map = existing ? JSON.parse(existing) : {};
    const next = Math.max(0, Number(map[dateKey] || 0) + 1);
    map[dateKey] = next;
    localStorage.setItem(storageKey, JSON.stringify(map));
    return next;
  } catch (error) {
    console.error('Error incrementing pending daily coins:', error);
  }
  return null;
};

export const decrementPendingDailyCoins = (dateKey = getUtcDateKey(), amount = 1) => {
  try {
    const storageKey = getScopedStorageKey(STORAGE_KEYS.PENDING_DAILY_COINS);
    const existing = localStorage.getItem(storageKey);
    const map = existing ? JSON.parse(existing) : {};
    const current = Number(map[dateKey] || 0);
    const next = Math.max(0, current - Math.max(1, amount));
    if (next === 0) {
      delete map[dateKey];
    } else {
      map[dateKey] = next;
    }
    localStorage.setItem(storageKey, JSON.stringify(map));
    return next;
  } catch (error) {
    console.error('Error decrementing pending daily coins:', error);
  }
  return null;
};
