import mongoose from 'mongoose';

const rewardLogSchema = new mongoose.Schema({
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  rewardType: {
    type: String,
    enum: ['coins', 'ticket', 'stars', 'ton'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  source: {
    type: String,
    enum: ['daily', 'weekly', 'monthly'],
    required: true
  },
  periodKey: {
    type: String,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

rewardLogSchema.index({ telegramId: 1, source: 1, periodKey: 1, rewardType: 1 }, { unique: true });
rewardLogSchema.index({ telegramId: 1, createdAt: 1 });

const RewardLog = mongoose.model('RewardLog', rewardLogSchema);

export default RewardLog;
