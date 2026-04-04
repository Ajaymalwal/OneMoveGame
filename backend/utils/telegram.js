import crypto from 'crypto';

const getInitDataMaxAgeSeconds = () => {
  const parsed = Number.parseInt(process.env.TELEGRAM_INIT_DATA_MAX_AGE_SECONDS || '86400', 10);
  if (!Number.isFinite(parsed) || parsed < 60) return 86400;
  return parsed;
};

const validateAuthDate = (authDateRaw) => {
  const authDate = Number.parseInt(String(authDateRaw || ''), 10);
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, error: 'Invalid auth_date in init data' };
  }

  const now = Math.floor(Date.now() / 1000);
  const maxAge = getInitDataMaxAgeSeconds();
  const maxFutureSkewSeconds = 30;

  if (authDate > now + maxFutureSkewSeconds) {
    return { ok: false, error: 'auth_date is in the future' };
  }

  if (now - authDate > maxAge) {
    return { ok: false, error: 'init data is expired' };
  }

  return { ok: true, error: null };
};

/**
 * Generate test Telegram data for development mode
 */
export const generateTestTelegramData = (testUserId = 123456789) => {
  const userData = {
    id: testUserId,
    first_name: 'Test',
    last_name: 'User',
    username: `testuser_${testUserId}`,
    language_code: 'en',
    is_bot: false,
    is_premium: false
  };

  const auth_date = Math.floor(Date.now() / 1000);
  
  // Create data check string
  const dataCheckString = [
    `user=${JSON.stringify(userData)}`,
    `auth_date=${auth_date}`
  ]
    .sort()
    .join('\n');

  // Calculate hash using test token
  const botToken = 'test-bot-token';
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const hash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  return {
    user: userData,
    auth_date,
    hash,
    // Format as URL params for convenience
    initData: `user=${encodeURIComponent(JSON.stringify(userData))}&auth_date=${auth_date}&hash=${hash}`
  };
};

/**
 * Verify Telegram Init Data
 * Validates the data integrity using HMAC
 */
export const verifyTelegramInitData = (initData) => {
  if (!initData) {
    return { isValid: false, user: null, error: 'No init data provided' };
  }

  try {
    const urlParams = new URLSearchParams(initData);
    const hash = urlParams.get('hash');
    const authDate = urlParams.get('auth_date');

    if (!hash) {
      return { isValid: false, user: null, error: 'No hash in init data' };
    }

    if (!/^[a-f0-9]{64}$/i.test(hash)) {
      return { isValid: false, user: null, error: 'Invalid hash format' };
    }

    const authDateCheck = validateAuthDate(authDate);
    if (!authDateCheck.ok) {
      return { isValid: false, user: null, error: authDateCheck.error };
    }

    // Development mode: Allow test token
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const isDev = process.env.NODE_ENV === 'development';

    if (!botToken && !isDev) {
      return { isValid: false, user: null, error: 'Missing TELEGRAM_BOT_TOKEN' };
    }

    const effectiveToken = botToken || 'test-bot-token';

    // For development with test token, we can be lenient
    if (isDev && effectiveToken === 'test-bot-token') {
      try {
        const userStr = urlParams.get('user');
        if (userStr) {
          const user = JSON.parse(userStr);
          return { isValid: true, user, error: null };
        }
      } catch (e) {
        return { isValid: false, user: null, error: 'Failed to parse user data' };
      }
    }

    // Production: Strict verification
    const dataCheckArr = [];
    for (const [key, value] of urlParams.entries()) {
      if (key !== 'hash') {
        dataCheckArr.push(`${key}=${value}`);
      }
    }
    const dataCheckString = dataCheckArr.sort().join('\n');

    // Verify HMAC
    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(effectiveToken)
      .digest();

    const hashBuffer = Buffer.from(hash, 'hex');
    const computed = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest();

    const isValid =
      hashBuffer.length === computed.length &&
      crypto.timingSafeEqual(hashBuffer, computed);

    if (!isValid) {
      return { isValid: false, user: null, error: 'Hash verification failed' };
    }

    const userStr = urlParams.get('user');
    if (!userStr) {
      return { isValid: false, user: null, error: 'No user data in init data' };
    }

    const user = JSON.parse(userStr);
    return { isValid: true, user, error: null };
  } catch (error) {
    console.error('Telegram verification error:', error);
    return { isValid: false, user: null, error: error.message };
  }
};

/**
 * Extract user profile from Telegram data
 */
export const extractTelegramUserProfile = (telegramUser) => {
  return {
    telegramId: telegramUser.id?.toString(),
    telegramUsername: telegramUser.username,
    telegramFirstName: telegramUser.first_name,
    telegramLastName: telegramUser.last_name,
    telegramPhotoUrl: telegramUser.photo_url,
    telegramLanguageCode: telegramUser.language_code,
    authMethod: 'telegram'
  };
};
