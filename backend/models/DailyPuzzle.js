import mongoose from 'mongoose';

const dailyPuzzleSchema = new mongoose.Schema({
  date: {
    type: String,
    required: true,
    unique: true,
    index: true // YYYY-MM-DD format
  },
  grid: {
    type: [[Number]],
    required: true
  },
  target: {
    type: Number,
    required: true
  },
  solution: {
    type: {
      type: String,
      enum: ['row', 'column']
    },
    index: Number,
    direction: {
      type: String,
      enum: ['left', 'right', 'up', 'down']
    }
  },
  totalAttempts: {
    type: Number,
    default: 0
  },
  totalSolved: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

const DailyPuzzle = mongoose.model('DailyPuzzle', dailyPuzzleSchema);

export default DailyPuzzle;
