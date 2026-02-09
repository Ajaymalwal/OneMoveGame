import mongoose from 'mongoose';

const dailyPuzzleAttemptSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  date: {
    type: String,
    required: true,
    index: true // YYYY-MM-DD format
  },
  solved: {
    type: Boolean,
    required: true
  },
  timeToSolve: {
    type: Number, // milliseconds
    default: null
  },
  coinsEarned: {
    type: Number,
    default: 0
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date,
    default: null
  },
  hasSubmitted: {
    type: Boolean,
    default: false
  },
  attemptedAt: {
    type: Date,
    default: Date.now
  },
  attempts: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Compound index to ensure one attempt per user per day
dailyPuzzleAttemptSchema.index({ userId: 1, date: 1 }, { unique: true });

const DailyPuzzleAttempt = mongoose.model('DailyPuzzleAttempt', dailyPuzzleAttemptSchema);

export default DailyPuzzleAttempt;
