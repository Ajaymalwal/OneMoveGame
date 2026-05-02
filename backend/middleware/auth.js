import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/User.js';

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
 * Protect routes - require authentication
 */
export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      // Get token from header
      token = req.headers.authorization.split(' ')[1];

      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Get user from token
      req.user = await User.findById(decoded.id).select('-password');

      if (!req.user) {
        return res.status(401).json({ message: 'User not found' });
      }

      User.updateOne(
        { _id: req.user._id },
        { $set: { lastActiveAt: new Date() } }
      ).catch((error) => {
        console.warn('Failed to update lastActiveAt:', error);
      });

      next();
    } catch (error) {
      console.error('Auth middleware error:', error);
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};

/**
 * Generate JWT token
 */
export const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d'
  });
};

const getAdminIds = () =>
  (process.env.TELEGRAM_ADMIN_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

export const isAdminUser = (user) => {
  if (!user?.telegramId) return false;
  const adminIds = getAdminIds();
  return adminIds.includes(String(user.telegramId));
};

export const requireAdmin = (req, res, next) => {
  if (isAdminUser(req.user)) return next();
  return res.status(403).json({ message: 'Admin access required' });
};

export const requireInternalOrAdmin = (req, res, next) => {
  const internalKey = process.env.INTERNAL_API_KEY;
  const provided = req.headers['x-internal-key'];

  if (internalKey && provided === internalKey) return next();
  if (isAdminUser(req.user)) return next();

  return res.status(403).json({ message: 'Forbidden' });
};

/**
 * Verify Telegram Init Data
 * Validates the data integrity using HMAC
 */
export const verifyTelegramData = async (initData) => {
  if (!initData) {
    return { isValid: false, data: null };
  }

  try {
    const urlParams = new URLSearchParams(initData);
    const hash = urlParams.get('hash');
    const authDate = urlParams.get('auth_date');
    
    if (!hash) {
      return { isValid: false, data: null };
    }

    if (!/^[a-f0-9]{64}$/i.test(hash)) {
      return { isValid: false, data: null };
    }

    const authDateCheck = validateAuthDate(authDate);
    if (!authDateCheck.ok) {
      return { isValid: false, data: null };
    }

    // Create data check string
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
      .update(process.env.TELEGRAM_BOT_TOKEN || 'test-bot-token')
      .digest();

    const hashBuffer = Buffer.from(hash, 'hex');
    const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest();

    const isValid =
      hashBuffer.length === computed.length &&
      crypto.timingSafeEqual(hashBuffer, computed);

    if (isValid) {
      const user = JSON.parse(urlParams.get('user'));
      return { isValid: true, data: user };
    }

    return { isValid: false, data: null };
  } catch (error) {
    console.error('Telegram verification error:', error);
    return { isValid: false, data: null };
  }
};

