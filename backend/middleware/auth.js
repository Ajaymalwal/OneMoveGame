import jwt from 'jsonwebtoken';
import User from '../models/User.js';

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

const isAdminUser = (user) => {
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
    
    if (!hash) {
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
    const crypto = await import('crypto');
    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(process.env.TELEGRAM_BOT_TOKEN || 'test-bot-token')
      .digest();

    const hashBuffer = Buffer.from(hash, 'hex');
    const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest();

    const isValid = Buffer.compare(hashBuffer, computed) === 0;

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

