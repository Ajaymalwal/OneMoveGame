/**
 * Telegram Mini App Authentication Service
 * Handles authentication with Telegram mini app in production
 * and test data generation in development
 */

// Check if Telegram Web App SDK is available
export const getTelegramWebApp = () => {
  if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
    return window.Telegram.WebApp;
  }
  return null;
};

/**
 * Initialize Telegram Web App
 */
export const initTelegramWebApp = () => {
  const tg = getTelegramWebApp();
  if (tg) {
    tg.ready();
    return tg;
  }
  return null;
};

/**
 * Get Telegram init data for authentication
 * In production: extracts from Telegram.WebApp
 * In development: returns null (will use test data)
 */
export const getTelegramInitData = () => {
  const tg = getTelegramWebApp();
  
  if (tg && tg.initData) {
    return tg.initData;
  }
  
  return null;
};

/**
 * Get user data from Telegram Web App
 */
export const getTelegramUserData = () => {
  const tg = getTelegramWebApp();
  
  if (tg && tg.initDataUnsafe?.user) {
    return tg.initDataUnsafe.user;
  }
  
  return null;
};

/**
 * Check if running in Telegram context
 */
export const isInTelegramContext = () => {
  return getTelegramWebApp() !== null && getTelegramInitData() !== null;
};

/**
 * Get Telegram user ID
 */
export const getTelegramUserId = () => {
  const userData = getTelegramUserData();
  return userData?.id || null;
};

/**
 * Expand Telegram Web App to full screen
 */
export const expandTelegramWebApp = () => {
  const tg = getTelegramWebApp();
  if (tg && tg.expand) {
    tg.expand();
  }
};

/**
 * Close Telegram Web App
 */
export const closeTelegramWebApp = () => {
  const tg = getTelegramWebApp();
  if (tg && tg.close) {
    tg.close();
  }
};

/**
 * Set Telegram Web App button (for actions like share, etc.)
 */
export const setTelegramMainButton = (options = {}) => {
  const tg = getTelegramWebApp();
  if (tg && tg.MainButton) {
    if (options.show) {
      tg.MainButton.show();
    }
    if (options.hide) {
      tg.MainButton.hide();
    }
    if (options.setText) {
      tg.MainButton.setText(options.setText);
    }
    if (options.onClick) {
      tg.onEvent('mainButtonClicked', options.onClick);
    }
  }
};

/**
 * Show popup in Telegram
 */
export const showTelegramPopup = (message, buttons = null) => {
  const tg = getTelegramWebApp();
  if (tg && tg.showPopup) {
    tg.showPopup({
      title: 'One Move Game',
      message: message,
      buttons: buttons || [{ id: 'close', type: 'close' }]
    });
  }
};

/**
 * Share game to Telegram
 */
export const shareTelegramGame = (text = 'Check out One Move Game!') => {
  const tg = getTelegramWebApp();
  if (tg && tg.shareToChat) {
    tg.shareToChat(text);
  }
};
