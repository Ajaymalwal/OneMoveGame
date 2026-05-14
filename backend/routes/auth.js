import express from 'express';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import { generateToken, isAdminUser } from '../middleware/auth.js';
import { 
  verifyTelegramInitData, 
  extractTelegramUserProfile, 
  generateTestTelegramData 
} from '../utils/telegram.js';
import { recordEarning } from '../utils/earnings.js';

const router = express.Router();

const JOIN_BONUS_TON = 0.01;

const generateReferralCode = () => {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
};

const generateUniqueReferralCode = async () => {
  let code = generateReferralCode();
  let exists = await User.findOne({ referralCode: code });
  while (exists) {
    code = generateReferralCode();
    exists = await User.findOne({ referralCode: code });
  }
  return code;
};

/**
 * @route   POST /api/auth/telegram
 * @desc    Authenticate with Telegram Mini App
 * @access  Public
 */
router.post('/telegram', [
  body('initData').notEmpty().trim()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { initData } = req.body;

    // Verify Telegram data
    const verification = verifyTelegramInitData(initData);
    if (!verification.isValid) {
      console.warn('Telegram verification failed:', verification.error);
      return res.status(401).json({ 
        message: 'Invalid Telegram data',
        error: verification.error 
      });
    }

    const telegramUser = verification.user;
    
    // Extract user profile
    const userProfile = extractTelegramUserProfile(telegramUser);

    // Check if user exists
    const telegramId = userProfile.telegramId;
    const telegramIdNumber = Number(telegramId);

    let user = await User.findOne({
      telegramId: {
        $in: Number.isFinite(telegramIdNumber)
          ? [telegramId, telegramIdNumber]
          : [telegramId]
      }
    });

    if (!user) {
      // Create new user
      user = await User.create({
        ...userProfile,
        referralCode: await generateUniqueReferralCode(),
        coins: 150,
        tonBalance: JOIN_BONUS_TON,
        joinBonusGrantedAt: new Date(),
        completedLevels: [],
        currentLevel: 1,
        level: 1,
        tickets: 0,
        stars: 0,
        lastActiveAt: new Date()
      });
      await recordEarning({
        user,
        currency: 'ton',
        amount: JOIN_BONUS_TON,
        source: 'join_bonus',
        reason: 'New player join bonus',
        eventKey: `join_bonus:${user._id}`
      });
      console.log('New user created:', user._id);
    } else {
      // Update last login
      user.lastLoginAt = new Date();
      user.lastActiveAt = new Date();
      // Update Telegram info in case it changed
      user.telegramUsername = userProfile.telegramUsername;
      user.telegramFirstName = userProfile.telegramFirstName;
      user.telegramLastName = userProfile.telegramLastName;
      user.telegramPhotoUrl = userProfile.telegramPhotoUrl;
      user.telegramLanguageCode = userProfile.telegramLanguageCode;
      if (!user.referralCode) {
        user.referralCode = await generateUniqueReferralCode();
      }
      await user.save();
    }

    // Generate token
    const token = generateToken(user._id);

    // Return user data with minimal info to not overload client storage
    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        telegramId: user.telegramId,
        telegramUsername: user.telegramUsername,
        telegramFirstName: user.telegramFirstName,
        coins: user.coins,
        tickets: user.tickets,
        stars: user.stars,
        tonBalance: user.tonBalance || 0,
        tonPending: user.tonPending || 0,
        tonWalletAddress: user.tonWalletAddress || null,
        joinBonus: {
          amountTon: user.joinBonusGrantedAt ? JOIN_BONUS_TON : 0,
          granted: Boolean(user.joinBonusGrantedAt)
        },
        currentLevel: user.currentLevel,
        level: user.level,
        completedLevels: user.completedLevels,
        isAdmin: isAdminUser(user),
        onboardingCompleted: user.onboardingCompleted || false,
        dailyPuzzleStats: user.dailyPuzzleStats
      }
    });
  } catch (error) {
    console.error('Telegram auth error:', error);
    res.status(500).json({ message: 'Server error during Telegram authentication' });
  }
});

/**
 * @route   POST /api/auth/telegram/test
 * @desc    Get test Telegram data for development
 * @access  Public (DEV ONLY)
 */
router.post('/telegram/test', (req, res) => {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(403).json({ message: 'This endpoint is only available in development' });
  }

  try {
    const { userId } = req.body;
    const testData = generateTestTelegramData(userId || 123456789);
    
    res.json({
      success: true,
      testData,
      message: 'Use the initData field to authenticate'
    });
  } catch (error) {
    console.error('Test data generation error:', error);
    res.status(500).json({ message: 'Error generating test data' });
  }
});

/**
 * @route   POST /api/auth/register
 * @desc    Register new user (legacy - email/password)
 * @access  Public
 */
router.post('/register', [
  body('username').trim().isLength({ min: 3, max: 20 }),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 })
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { username, email, password } = req.body;

    // Check if user exists
    const userExists = await User.findOne({ $or: [{ email }, { username }] });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Create user
    const user = await User.create({
      username,
      email,
      password,
      authMethod: 'email',
      referralCode: await generateUniqueReferralCode(),
      tonBalance: JOIN_BONUS_TON,
      joinBonusGrantedAt: new Date()
    });

    res.status(201).json({
      _id: user._id,
      username: user.username,
      email: user.email,
      coins: user.coins,
      tickets: user.tickets,
      stars: user.stars,
      tonBalance: user.tonBalance || 0,
      tonPending: user.tonPending || 0,
      tonWalletAddress: user.tonWalletAddress || null,
      joinBonus: {
        amountTon: user.joinBonusGrantedAt ? JOIN_BONUS_TON : 0,
        granted: Boolean(user.joinBonusGrantedAt)
      },
      level: user.level,
      token: generateToken(user._id)
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Login user (legacy - email/password)
 * @access  Public
 */
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').exists()
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  try {
    const { email, password } = req.body;

    // Check user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Check password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    res.json({
      _id: user._id,
      username: user.username,
      email: user.email,
      coins: user.coins,
      currentLevel: user.currentLevel,
      level: user.level,
      tickets: user.tickets,
      stars: user.stars,
      tonBalance: user.tonBalance || 0,
      tonPending: user.tonPending || 0,
      tonWalletAddress: user.tonWalletAddress || null,
      completedLevels: user.completedLevels,
      onboardingCompleted: user.onboardingCompleted || false,
      token: generateToken(user._id)
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/auth/guest
 * @desc    Create guest account
 * @access  Public
 */
router.post('/guest', async (req, res) => {
  try {
    const guestId = `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const user = await User.create({
      username: guestId,
      email: `${guestId}@guest.local`,
      password: Math.random().toString(36).substr(2, 15),
      referralCode: await generateUniqueReferralCode(),
      tonBalance: JOIN_BONUS_TON,
      joinBonusGrantedAt: new Date()
    });

    res.status(201).json({
      _id: user._id,
      username: user.username,
      coins: user.coins,
      tickets: user.tickets,
      stars: user.stars,
      tonBalance: user.tonBalance || 0,
      tonPending: user.tonPending || 0,
      tonWalletAddress: user.tonWalletAddress || null,
      joinBonus: {
        amountTon: user.joinBonusGrantedAt ? JOIN_BONUS_TON : 0,
        granted: Boolean(user.joinBonusGrantedAt)
      },
      level: user.level,
      isGuest: true,
      onboardingCompleted: user.onboardingCompleted || false,
      token: generateToken(user._id)
    });
  } catch (error) {
    console.error('Guest account error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
