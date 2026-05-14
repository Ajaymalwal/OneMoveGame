import mongoose from 'mongoose';

const miniAppTaskReviewSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  telegramId: {
    type: String,
    required: true,
    index: true
  },
  taskId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Task',
    required: true,
    index: true
  },
  referralLink: {
    type: String,
    required: true
  },
  screenshotFileId: {
    type: String,
    default: null
  },
  adminChatId: {
    type: String,
    default: null
  },
  adminMessageId: {
    type: Number,
    default: null
  },
  status: {
    type: String,
    enum: ['awaiting_screenshot', 'pending_admin', 'approved', 'rejected'],
    default: 'awaiting_screenshot',
    index: true
  },
  reviewedBy: {
    type: String,
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  rejectionReason: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

miniAppTaskReviewSchema.index({ userId: 1, taskId: 1, status: 1 });

const MiniAppTaskReview = mongoose.model('MiniAppTaskReview', miniAppTaskReviewSchema);

export default MiniAppTaskReview;
