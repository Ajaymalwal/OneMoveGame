import mongoose from 'mongoose';

const gamePuzzleSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  mode: {
    type: String,
    enum: ['normal', 'map'],
    required: true,
    index: true
  },
  level: {
    type: Number,
    required: true,
    index: true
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
  isConsumed: {
    type: Boolean,
    default: false
  },
  consumedAt: {
    type: Date,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

gamePuzzleSchema.index({ userId: 1, createdAt: -1 });

gamePuzzleSchema.index({ userId: 1, mode: 1, level: 1 });

const GamePuzzle = mongoose.model('GamePuzzle', gamePuzzleSchema);

export default GamePuzzle;
