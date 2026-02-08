import mongoose from 'mongoose';

const leaderboardEntrySchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['daily', 'weekly', 'monthly', 'daily_puzzle'],
    required: true,
    index: true
  },
  periodKey: {
    type: String,
    required: true,
    index: true
  },
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  username: {
    type: String,
    required: true
  },
  score: {
    type: Number,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

leaderboardEntrySchema.index({ type: 1, periodKey: 1, telegramId: 1 }, { unique: true });
leaderboardEntrySchema.index({ type: 1, periodKey: 1, score: 1 });

const LeaderboardEntry = mongoose.model('LeaderboardEntry', leaderboardEntrySchema);

export default LeaderboardEntry;
