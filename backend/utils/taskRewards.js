import { updateCoinLeaderboards } from './leaderboardCoins.js';
import { recordEarning } from './earnings.js';

export const getTaskIdString = (taskId) => taskId?.toString?.() || String(taskId || '');

export const hasCompletedTask = (user, taskId) => {
  const taskIdString = getTaskIdString(taskId);
  return (user.completedTasks || []).some(
    (entry) => getTaskIdString(entry.taskId) === taskIdString
  );
};

export const applyTaskReward = async ({
  user,
  task,
  confirmationMethod = null,
  referralCode = null,
  referralLink = null,
  context = {}
}) => {
  if (!user || !task) {
    const error = new Error('User and task are required');
    error.statusCode = 400;
    throw error;
  }

  if (hasCompletedTask(user, task._id)) {
    const error = new Error('Task already completed');
    error.statusCode = 400;
    throw error;
  }

  const rewardCurrency = task.rewardCurrency || 'coins';
  const rewardAmount = task.reward;
  let rewardMessage = '';

  user.completedTasks.push({
    taskId: task._id,
    reward: rewardAmount,
    completedAt: new Date(),
    referralCode: referralCode || undefined,
    referralLink: referralLink || undefined,
    confirmationMethod: confirmationMethod || undefined
  });

  if (rewardCurrency === 'coins') {
    user.coins += rewardAmount;
    rewardMessage = `Task completed! You earned ${rewardAmount} coins`;
  } else if (rewardCurrency === 'ton') {
    user.tonBalance = (user.tonBalance || 0) + rewardAmount;
    rewardMessage = `Task completed! You earned ${rewardAmount} TON`;
  } else if (rewardCurrency === 'tickets') {
    user.tickets = (user.tickets || 0) + rewardAmount;
    rewardMessage = `Task completed! You earned ${rewardAmount} tickets`;
  }

  await user.save();

  if (rewardCurrency === 'coins' && rewardAmount) {
    await updateCoinLeaderboards(user, rewardAmount);
  }

  task.completionCount += 1;
  await task.save();

  await recordEarning({
    user,
    currency: rewardCurrency,
    amount: rewardAmount,
    source: 'task',
    reason: `Task reward: ${task.title}`,
    eventKey: `task:${task._id}`,
    context: {
      taskId: task._id,
      taskType: task.type,
      confirmationMethod,
      referralCode,
      referralLink,
      ...context
    }
  });

  return {
    success: true,
    coins: user.coins,
    tickets: user.tickets || 0,
    tonBalance: user.tonBalance || 0,
    rewardEarned: rewardAmount,
    rewardCurrency,
    message: rewardMessage
  };
};
