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
 * Get Telegram start parameter (startapp)
 */
export const getTelegramStartParam = () => {
  const tg = getTelegramWebApp();
  return tg?.initDataUnsafe?.start_param || null;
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
 * Control Telegram Mini App BackButton visibility.
 */
export const setTelegramBackButtonVisible = (isVisible) => {
  const tg = getTelegramWebApp();
  const backButton = tg?.BackButton;

  if (!backButton) {
    return;
  }

  if (isVisible) {
    backButton.show?.();
  } else {
    backButton.hide?.();
  }
};

/**
 * Subscribe to Telegram Mini App BackButton clicks.
 * Returns an unsubscribe cleanup function.
 */
export const onTelegramBackButtonClick = (callback) => {
  const tg = getTelegramWebApp();
  const backButton = tg?.BackButton;

  if (!tg || !backButton || typeof callback !== 'function') {
    return () => {};
  }

  if (typeof backButton.onClick === 'function' && typeof backButton.offClick === 'function') {
    backButton.onClick(callback);
    return () => backButton.offClick(callback);
  }

  if (typeof tg.onEvent === 'function' && typeof tg.offEvent === 'function') {
    tg.onEvent('backButtonClicked', callback);
    return () => tg.offEvent('backButtonClicked', callback);
  }

  return () => {};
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

/**
 * Share text via Telegram Mini App or system share
 */
export const shareTextWithApps = async ({ text, url } = {}) => {
  const message = [text, url].filter(Boolean).join('\n');
  const tg = getTelegramWebApp();

  if (tg && tg.shareToChat) {
    tg.shareToChat(message);
    return true;
  }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ text: message, url });
      return true;
    } catch (error) {
      if (error?.name === 'AbortError') {
        return false;
      }
      throw error;
    }
  }

  if (typeof window !== 'undefined') {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url || '')}&text=${encodeURIComponent(text || '')}`;
    window.open(shareUrl, '_blank');
    return true;
  }

  return false;
};

/**
 * Open a Telegram invoice and resolve with payment status.
 */
export const openTelegramInvoice = (invoiceLink) => {
  const tg = getTelegramWebApp();
  if (!tg || typeof tg.openInvoice !== 'function') {
    throw new Error('Telegram invoice is not available in this context');
  }

  return new Promise((resolve, reject) => {
    try {
      tg.openInvoice(invoiceLink, (status) => {
        resolve(status || 'unknown');
      });
    } catch (error) {
      reject(error);
    }
  });
};
