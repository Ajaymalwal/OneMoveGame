import mongoose from 'mongoose';

const leaderboardSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  username: {
    type: String,
    required: true
  },
  date: {
    type: String,
    required: true,
    index: true // YYYY-MM-DD format for daily leaderboard
  },
  timeToSolve: {
    type: Number,
    required: true // milliseconds
  },
  rank: {
    type: Number
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Compound index for efficient queries
leaderboardSchema.index({ date: 1, timeToSolve: 1 });
leaderboardSchema.index({ userId: 1, date: 1 }, { unique: true });

const Leaderboard = mongoose.model('Leaderboard', leaderboardSchema);

export default Leaderboard;
