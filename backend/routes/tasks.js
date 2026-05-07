import express from 'express';
import Task from '../models/Task.js';
import { protect, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

/**
 * @route   GET /api/tasks
 * @desc    Get all active tasks
 * @access  Public
 */
router.get('/', async (req, res) => {
  try {
    const tasks = await Task.find({ isActive: true }).sort({ order: 1 });
    res.json(tasks);
  } catch (error) {
    console.error('Get tasks error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   POST /api/tasks
 * @desc    Create a new task (Admin)
 * @access  Private - Admin only
 */
router.post('/', protect, requireAdmin, async (req, res) => {
  try {
    const { title, description, type, reward, rewardCurrency, channelUsername, groupUsername, miniappUrl, videoUrl, order } = req.body;

    // Validate required fields
    if (!title || !type || reward === undefined || reward === null) {
      return res.status(400).json({ message: 'Title, type, and reward are required' });
    }

    if (reward <= 0) {
      return res.status(400).json({ message: 'Reward must be greater than 0' });
    }

    const task = await Task.create({
      title,
      description,
      type,
      reward,
      rewardCurrency: rewardCurrency || 'coins',
      channelUsername,
      groupUsername,
      miniappUrl,
      videoUrl,
      order: order || 0
    });

    res.status(201).json(task);
  } catch (error) {
    console.error('Create task error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   PUT /api/tasks/:id
 * @desc    Update a task (Admin)
 * @access  Private - Admin only
 */
router.put('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const { title, description, type, reward, rewardCurrency, channelUsername, groupUsername, miniappUrl, videoUrl, order, isActive } = req.body;

    let task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (reward !== undefined && reward !== null && reward <= 0) {
      return res.status(400).json({ message: 'Reward must be greater than 0' });
    }

    task.title = title || task.title;
    task.description = description || task.description;
    task.type = type || task.type;
    task.reward = reward !== undefined ? reward : task.reward;
    task.rewardCurrency = rewardCurrency || task.rewardCurrency || 'coins';
    task.channelUsername = channelUsername !== undefined ? channelUsername : task.channelUsername;
    task.groupUsername = groupUsername !== undefined ? groupUsername : task.groupUsername;
    task.miniappUrl = miniappUrl !== undefined ? miniappUrl : task.miniappUrl;
    task.videoUrl = videoUrl !== undefined ? videoUrl : task.videoUrl;
    task.order = order !== undefined ? order : task.order;
    task.isActive = isActive !== undefined ? isActive : task.isActive;

    await task.save();

    res.json(task);
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @route   DELETE /api/tasks/:id
 * @desc    Delete a task (Admin)
 * @access  Private - Admin only
 */
router.delete('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    await Task.findByIdAndDelete(req.params.id);

    res.json({ message: 'Task deleted' });
  } catch (error) {
    console.error('Delete task error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
