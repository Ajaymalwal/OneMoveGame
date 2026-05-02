import mongoose from 'mongoose';

const adEventSchema = new mongoose.Schema({
  telegramId: {
    type: String,
    default: null,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  network: {
    type: String,
    default: 'monetag',
    index: true
  },
  eventName: {
    type: String,
    default: 'unknown',
    index: true
  },
  status: {
    type: String,
    enum: ['rewarded', 'ignored_event', 'limit_reached', 'too_fast', 'missing_user', 'user_not_found', 'invalid_secret', 'error'],
    required: true,
    index: true
  },
  rewardCoins: {
    type: Number,
    default: 0
  },
  reportedReward: {
    type: Number,
    default: null
  },
  ip: String,
  userAgent: String,
  params: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  }
}, {
  timestamps: true
});

adEventSchema.index({ createdAt: -1 });
adEventSchema.index({ telegramId: 1, createdAt: -1 });
adEventSchema.index({ status: 1, createdAt: -1 });

const AdEvent = mongoose.model('AdEvent', adEventSchema);

export default AdEvent;
