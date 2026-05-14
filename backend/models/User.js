import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  // Telegram Mini App Auth
  telegramId: {
    type: String,
    unique: true,
    sparse: true,
    required: true
  },
  telegramUsername: {
    type: String,
    sparse: true
  },
  telegramFirstName: String,
  telegramLastName: String,
  telegramPhotoUrl: String,
  telegramLanguageCode: String,
  telegramChatId: {
    type: String,
    sparse: true
  },
  
  // Legacy auth (if needed)
  username: {
    type: String,
    unique: true,
    sparse: true,
    trim: true,
    minlength: 3,
    maxlength: 20
  },
  email: {
    type: String,
    unique: true,
    sparse: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    minlength: 6,
    sparse: true
  },
  
  // Game Data
  coins: {
    type: Number,
    default: 150
  },
  tickets: {
    type: Number,
    default: 0
  },
  stars: {
    type: Number,
    default: 0
  },
  tonBalance: {
    type: Number,
    default: 0
  },
  tonPending: {
    type: Number,
    default: 0
  },
  tonWalletAddress: {
    type: String,
    default: null,
    index: true
  },
  tonWalletProvider: {
    type: String,
    default: null
  },
  tonWalletLinkedAt: {
    type: Date,
    default: null
  },
  tonLastPayoutAt: {
    type: Date,
    default: null
  },
  joinBonusGrantedAt: {
    type: Date,
    default: null
  },
  firstGameTonBonusGrantedAt: {
    type: Date,
    default: null
  },
  firstGameFirstHourBonusGrantedAt: {
    type: Date,
    default: null
  },
  existingUserWinBonusCampaignAt: {
    type: Date,
    default: null
  },
  existingUserWinBonusEligibleUntil: {
    type: Date,
    default: null
  },
  existingUserWinBonusAmountTon: {
    type: Number,
    default: null
  },
  existingUserWinBonusAwardedAt: {
    type: Date,
    default: null
  },
  completedLevels: [{
    type: Number
  }],
  currentLevel: {
    type: Number,
    default: 1
  },
  level: {
    type: Number,
    default: 1
  },
  totalGamesPlayed: {
    type: Number,
    default: 0
  },
  totalWins: {
    type: Number,
    default: 0
  },
  totalLosses: {
    type: Number,
    default: 0
  },
  dailyPuzzleStats: {
    totalPlayed: { type: Number, default: 0 },
    totalSolved: { type: Number, default: 0 },
    currentStreak: { type: Number, default: 0 },
    bestStreak: { type: Number, default: 0 },
    lastSolvedDate: Date
  },
  dailyActiveStats: {
    streakDay: { type: Number, default: 0 },
    maxStreakDay: { type: Number, default: 0 },
    lastClaimDate: { type: String, default: null },
    lastWinDate: { type: String, default: null }
  },
  
  // Tasks Tracking
  completedTasks: [{
    taskId: mongoose.Schema.Types.ObjectId,
    completedAt: { type: Date, default: Date.now },
    reward: Number,
    referralCode: String,
    referralLink: String,
    confirmationMethod: String
  }],
  pendingMiniAppTask: {
    taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', default: null },
    requestedAt: { type: Date, default: null },
    referralLink: { type: String, default: null },
    reviewId: { type: mongoose.Schema.Types.ObjectId, ref: 'MiniAppTaskReview', default: null },
    stage: { type: String, default: null }
  },

  // Ad Task Tracking (daily reset)
  adTaskStats: {
    dailyCount: { type: Number, default: 0 },
    lastResetDate: Date,
    lastClaimedAt: Date
  },

  engagementMessageStats: {
    weeklyLeaderboardReminderAt: { type: Date, default: null },
    monthlyLeaderboardReminderAt: { type: Date, default: null },
    inactiveWinBonusReminderAt: { type: Date, default: null },
    referralReminderAt: { type: Date, default: null }
  },

  ticketShopStats: {
    dailyPurchased: { type: Number, default: 0 },
    lastPurchaseDate: { type: String, default: null }
  },

  economyStats: {
    lastResetDate: { type: String, default: null },
    retryPaidCount: { type: Number, default: 0 },
    solutionPaidCount: { type: Number, default: 0 },
    hintPaidCount: { type: Number, default: 0 },
    boostsBoughtCount: { type: Number, default: 0 }
  },

  activeBoost: {
    id: { type: String, default: null },
    multiplier: { type: Number, default: 1 },
    expiresAt: { type: Date, default: null }
  },

  // Referral System
  referralCode: {
    type: String,
    unique: true,
    sparse: true
  },
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  referrals: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    referredAt: { type: Date, default: Date.now },
    firstLevelCompletedAt: { type: Date, default: null },
    tonReward: { type: Number, default: 0 },
    tonRewardClaimedAt: { type: Date, default: null }
  }],
  referralStats: {
    totalReferrals: { type: Number, default: 0 },
    totalRewards: { type: Number, default: 0 },
    totalTonEarned: { type: Number, default: 0 },
    tonPending: { type: Number, default: 0 }
  },
  
  // Profile Settings
  authMethod: {
    type: String,
    enum: ['telegram', 'email', 'guest'],
    default: 'telegram'
  },
  onboardingCompleted: {
    type: Boolean,
    default: false
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  lastLoginAt: {
    type: Date,
    default: Date.now
  },
  lastActiveAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});


// Hash password before saving (only for legacy auth)
userSchema.pre('save', async function(next) {
  if (this.currentLevel && this.level !== this.currentLevel) {
    this.level = this.currentLevel;
  }

  if (!this.isModified('password') || !this.password) {
    return next();
  }
  
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Method to compare password (legacy)
userSchema.methods.comparePassword = async function(candidatePassword) {
  if (!this.password) return false;
  return await bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);

export default User;
