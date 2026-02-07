import mongoose from 'mongoose';

const gameStatsSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  levelStats: [{
    level: Number,
    attempts: Number,
    wins: Number,
    losses: Number,
    bestTime: Number,
    lastPlayed: Date
  }],
  achievements: [{
    type: String,
    unlockedAt: Date
  }],
  favoriteLevel: {
    type: Number,
    default: null
  },
  averageTime: {
    type: Number,
    default: 0
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

const GameStats = mongoose.model('GameStats', gameStatsSchema);

export default GameStats;
