import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true
  },
  description: String,
  type: {
    type: String,
    enum: ['channel', 'group', 'miniapp', 'video', 'custom'],
    required: true
  },
  reward: {
    type: Number,
    required: true,
    default: 50
  },
  rewardCurrency: {
    type: String,
    enum: ['coins', 'ton', 'tickets'],
    default: 'coins'
  },
  
  // Task Details
  channelUsername: String, // For Telegram channel follow
  groupUsername: String,   // For Telegram group join
  miniappUrl: String,      // For mini app launch
  videoUrl: String,        // For video watch
  customData: mongoose.Schema.Types.Mixed,
  
  // Status
  isActive: {
    type: Boolean,
    default: true
  },
  order: {
    type: Number,
    default: 0
  },
  
  // Completion tracking
  completionCount: {
    type: Number,
    default: 0
  },
  
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

const Task = mongoose.model('Task', taskSchema);

export default Task;
