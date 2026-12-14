import axios from 'axios';
import { clearAuthSession, getAuthToken } from '../utils/persistence';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Add token to requests
api.interceptors.request.use(
  (config) => {
    const token = getAuthToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Handle response errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.skipAuthRedirect) {
      // Token expired or invalid
      clearAuthSession();
      window.location.href = '/';
    }
    return Promise.reject(error);
  }
);

// Authentication APIs
export const authAPI = {
  // Telegram Mini App Authentication
  telegramAuth: (initData, signal) => api.post('/auth/telegram', { initData }, {
    signal, timeout: 12000, skipAuthRedirect: true
  }),
  getTelegramTestData: (userId) => api.post('/auth/telegram/test', { userId }),
  
  // Legacy authentication
  register: (userData) => api.post('/auth/register', userData),
  login: (credentials) => api.post('/auth/login', credentials),
  guest: () => api.post('/auth/guest')
};

// Daily Puzzle APIs
export const dailyPuzzleAPI = {
  getToday: () => api.get('/daily-puzzle/today'),
  submit: (data) => api.post('/daily-puzzle/submit', data),
  getLeaderboard: (date) => api.get('/daily-puzzle/leaderboard', { params: { date } }),
  getStats: () => api.get('/daily-puzzle/stats')
};

// Game APIs
export const gameAPI = {
  getPuzzle: (mode = 'normal', level) => api.post('/game/puzzle', { mode, level }),
  submitMove: (puzzleId, mode, move, timeToSolve, meta = {}) => api.post('/game/submit-move', {
    puzzleId,
    mode,
    move,
    timeToSolve,
    ...meta
  })
};

// User APIs
export const userAPI = {
  getProfile: () => api.get('/user/profile'),
  getStats: () => api.get('/user/stats'),
  getEarningHistory: (limit = 30) => api.get('/user/earnings/history', { params: { limit } }),
  
  // Retry skip
  skipRetryWithCoins: () => api.post('/user/retry/skip'),
  getPurchaseQuote: (itemId) => api.get('/user/purchase-quote', { params: itemId ? { itemId } : {} }),
  purchaseItem: (itemId, currency = 'coins', context = {}) => api.post('/user/purchase', { itemId, currency, context }),
  getStarsTopupPackages: () => api.get('/user/stars/topup/packages'),
  createStarsTopupInvoice: (packageId, context = {}) => api.post('/user/stars/topup/invoice', { packageId, context }),
  createStarsPurchaseInvoice: (itemId, expectedStars, context = {}) =>
    api.post('/user/purchase/stars/invoice', { itemId, expectedStars, context }),
  getStarsTopupStatus: (payload) => api.get('/user/stars/topup/status', { params: { payload } }),
  cancelStarsPayment: (payload) => api.post('/user/stars/payment/cancel', { payload }),
  getAdminStarsTopups: ({ status = 'all', page = 1, limit = 50 } = {}) =>
    api.get('/user/admin/stars-topups', { params: { status, page, limit } }),
  
  // Tasks
  getTasks: () => api.get('/user/tasks'),
  completeTask: (taskId) => api.post('/user/complete-task', { taskId }),
  requestMiniAppTaskConfirmation: (taskId) => api.post('/user/miniapp-task/request-confirmation', { taskId }),
  getCompletedTasks: () => api.get('/user/completed-tasks'),

  // Ad Tasks
  claimAdTaskReward: () => api.post('/user/ad-task/reward'),
  getAdTaskStatus: () => api.get('/user/ad-task/status'),
  getDailyActiveStatus: () => api.get('/user/daily-active/status'),
  claimDailyActiveReward: () => api.post('/user/daily-active/claim'),

  // Referrals
  getReferralInfo: () => api.get('/user/referral'),
  applyReferralCode: (code) => api.post('/user/referral/apply', { code }),
  getReferralRewards: () => api.get('/user/referral-rewards'),
  checkReferralRewards: () => api.post('/user/check-referral-rewards'),

  // Achievements
  getAchievements: () => api.get('/user/achievements'),
  checkAchievements: () => api.post('/user/achievements/check'),

  // TON Wallet
  linkTonWallet: (address, provider) => api.post('/user/ton-wallet', { address, provider }),
  unlinkTonWallet: () => api.delete('/user/ton-wallet'),

  // Onboarding
  completeOnboarding: () => api.post('/user/complete-onboarding')
};

// Config APIs
export const configAPI = {
  getGameplay: () => api.get('/config/gameplay'),
  getLeaderboards: () => api.get('/config/leaderboards'),
  getLeaderboardEligibility: () => api.get('/config/leaderboards/eligibility')
};

// Tasks APIs (Public)
export const tasksAPI = {
  getAll: () => api.get('/tasks'),
  create: (taskData) => api.post('/tasks', taskData),
  update: (taskId, taskData) => api.put(`/tasks/${taskId}`, taskData),
  delete: (taskId) => api.delete(`/tasks/${taskId}`)
};

// Leaderboard APIs
export const leaderboardAPI = {
  getEligibility: () => api.get('/leaderboards/eligibility'),
  getLeaderboard: (type, periodKey) => api.get(`/leaderboards/${type}`, { params: { periodKey } }),
  enterLeaderboard: (type) => api.post(`/leaderboards/${type}/enter`),
  getPayouts: ({ status = 'pending', page = 1, limit = 50, token } = {}) => api.get('/leaderboards/payouts', {
    params: { status, page, limit },
    headers: token ? { 'x-cron-token': token } : {},
    skipAuthRedirect: true
  }),
  processPayouts: ({ limit = 25, token } = {}) => api.post('/leaderboards/payouts/process', {
    limit
  }, {
    headers: token ? { 'x-cron-token': token } : {},
    skipAuthRedirect: true
  })
};

// Admin APIs
export const adminAPI = {
  getOverview: ({ days = 7 } = {}) => api.get('/admin/overview', { params: { days } }),
  getUsers: ({ page = 1, limit = 25, search = '', sort = 'lastActiveAt', direction = 'desc' } = {}) =>
    api.get('/admin/users', { params: { page, limit, search, sort, direction } }),
  getUserDetail: (id) => api.get(`/admin/users/${encodeURIComponent(id)}`)
};

export default api;

