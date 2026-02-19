import React, { useState, useEffect } from 'react'
import { userAPI } from '../../services/api'
import { showRewardedAd } from '../../services/ads'

const TASKS_SCREEN_CACHE_KEY = 'tasksScreenCacheV1'
const TASKS_SCREEN_CACHE_TTL_MS = 60 * 1000

const getCachedTasksScreen = () => {
  try {
    const raw = localStorage.getItem(TASKS_SCREEN_CACHE_KEY)
    if (!raw) return null
    const cached = JSON.parse(raw)
    if (!cached?.savedAt) return null
    if (Date.now() - cached.savedAt > TASKS_SCREEN_CACHE_TTL_MS) return null
    return cached
  } catch (error) {
    console.warn('Tasks cache read failed:', error)
    return null
  }
}

const setCachedTasksScreen = ({ tasks, completedCount, adTaskInfo }) => {
  try {
    localStorage.setItem(TASKS_SCREEN_CACHE_KEY, JSON.stringify({
      tasks,
      completedCount,
      adTaskInfo,
      savedAt: Date.now()
    }))
  } catch (error) {
    console.warn('Tasks cache write failed:', error)
  }
}

const TasksScreen = ({ onBack, coins, onCoinsChange, user, config }) => {
  const cached = getCachedTasksScreen()
  const [tasks, setTasks] = useState(cached?.tasks || [])
  const [loading, setLoading] = useState(!cached)
  const [refreshing, setRefreshing] = useState(false)
  const [claimingTaskId, setClaimingTaskId] = useState(null)
  const [error, setError] = useState(null)
  const [completedCount, setCompletedCount] = useState(cached?.completedCount || 0)
  const [adTaskInfo, setAdTaskInfo] = useState(cached?.adTaskInfo || { remaining: null, dailyLimit: null })
  const [adTaskLoading, setAdTaskLoading] = useState(false)

  const adTaskReward = config?.rewards?.adTaskRewardCoins ?? 10
  const adTaskDailyLimit = config?.limits?.adTaskDailyLimit ?? 5

  useEffect(() => {
    fetchTasks({ background: true })
    fetchAdStatus()
  }, [])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => {
      setError(null)
    }, 3000)
    return () => clearTimeout(timer)
  }, [error])

  const fetchTasks = async ({ background = false } = {}) => {
    if (background && tasks.length > 0) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setError(null)
    try {
      const response = await userAPI.getTasks()
      setTasks(response.data)
      
      // Count completed tasks
      const completed = response.data.filter(t => t.isCompleted).length
      setCompletedCount(completed)

      setCachedTasksScreen({
        tasks: response.data,
        completedCount: completed,
        adTaskInfo
      })
    } catch (err) {
      console.error('Error fetching tasks:', err)
      setError('Failed to load tasks')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const fetchAdStatus = async () => {
    try {
      const response = await userAPI.getAdTaskStatus()
      if (response?.data) {
        const nextAdTaskInfo = {
          remaining: response.data.remaining,
          dailyLimit: response.data.dailyLimit
        }
        setAdTaskInfo(nextAdTaskInfo)
        setCachedTasksScreen({
          tasks,
          completedCount,
          adTaskInfo: nextAdTaskInfo
        })
      }
    } catch (err) {
      console.warn('Error fetching ad task status:', err)
    }
  }

  const refreshProfileCoins = async () => {
    try {
      const response = await userAPI.getProfile()
      if (response?.data?.coins !== undefined) {
        onCoinsChange(response.data.coins)
      }
    } catch (err) {
      console.warn('Error refreshing profile:', err)
    }
  }

  const handleAdTaskReward = async () => {
    setAdTaskLoading(true)
    setError(null)
    try {
      await showRewardedAd()

      if (import.meta.env.PROD) {
        setAdTaskInfo((prev) => ({
          remaining: prev.remaining !== null
            ? Math.max(0, prev.remaining - 1)
            : prev.remaining,
          dailyLimit: prev.dailyLimit ?? adTaskDailyLimit
        }))
        alert('✅ Ad watched. Reward will be added shortly.')
        setTimeout(async () => {
          await refreshProfileCoins()
          await fetchAdStatus()
        }, 2000)
        return
      }

      const response = await userAPI.claimAdTaskReward()
      if (response.data?.success) {
        onCoinsChange(response.data.coins)
        const nextAdTaskInfo = {
          remaining: response.data.remaining,
          dailyLimit: response.data.dailyLimit
        }
        setAdTaskInfo(nextAdTaskInfo)
        setCachedTasksScreen({
          tasks,
          completedCount,
          adTaskInfo: nextAdTaskInfo
        })
        alert(`🎉 You earned ${response.data.rewardEarned} coins!`)
      }
    } catch (err) {
      console.error('Error claiming ad task reward:', err)
      setError(err.response?.data?.message || 'Daily ad limit reached')
    } finally {
      setAdTaskLoading(false)
    }
  }

  const completeTask = async (task) => {
    if (task.isCompleted) {
      return
    }

    setClaimingTaskId(task._id)
    try {
      // Handle different task types
      if (task.type === 'channel' && task.channelUsername) {
        // Open Telegram channel
        window.open(`https://t.me/${task.channelUsername}`, '_blank')
      } else if (task.type === 'group' && task.groupUsername) {
        // Open Telegram group
        window.open(`https://t.me/${task.groupUsername}`, '_blank')
      } else if (task.type === 'miniapp' && task.miniappUrl) {
        // Open mini app
        window.open(task.miniappUrl, '_blank')
      } else if (task.type === 'video' && task.videoUrl) {
        // Open video
        window.open(task.videoUrl, '_blank')
      }

      // After interaction, claim the reward
      setTimeout(async () => {
        try {
          const response = await userAPI.completeTask(task._id)
          
          if (response.data.success) {
            // Update UI
            onCoinsChange(response.data.coins)
            
            // Update task status
            setTasks(prev => 
              prev.map(t => 
                t._id === task._id 
                  ? { ...t, isCompleted: true }
                  : t
              )
            )
            setCompletedCount(prev => {
              const nextCompletedCount = prev + 1
              const nextTasks = tasks.map(t =>
                t._id === task._id
                  ? { ...t, isCompleted: true }
                  : t
              )
              setCachedTasksScreen({
                tasks: nextTasks,
                completedCount: nextCompletedCount,
                adTaskInfo
              })
              return nextCompletedCount
            })

            // Show success message
            alert(`🎉 Task completed!\nYou earned ${response.data.rewardEarned} coins!`)
          }
        } catch (err) {
          console.error('Error claiming reward:', err)
          setError('Failed to claim reward')
        } finally {
          setClaimingTaskId(null)
        }
      }, 2000) // Small delay to ensure user follows the action
    } catch (err) {
      console.error('Error opening task:', err)
      setError('Failed to open task')
      setClaimingTaskId(null)
    }
  }

  const getTaskIcon = (type) => {
    switch (type) {
      case 'channel':
        return 'share'
      case 'group':
        return 'group'
      case 'miniapp':
        return 'apps'
      case 'video':
        return 'play_circle'
      default:
        return 'task_alt'
    }
  }

  const getTaskColor = (type) => {
    switch (type) {
      case 'channel':
        return 'bg-blue-500/20 border-blue-500/50'
      case 'group':
        return 'bg-green-500/20 border-green-500/50'
      case 'miniapp':
        return 'bg-purple-500/20 border-purple-500/50'
      case 'video':
        return 'bg-orange-500/20 border-orange-500/50'
      default:
        return 'bg-gray-500/20 border-gray-500/50'
    }
  }

  if (loading) {
    return (
      <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin mb-4">
              <span className="material-symbols-outlined text-5xl text-primary">sports_esports</span>
            </div>
            <p className="text-gray-400">Loading tasks...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-background-light dark:bg-background-dark border-b border-zinc-200 dark:border-white/10 px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <button
              onClick={onBack}
              className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </button>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Tasks</h1>
          </div>
          <div className="flex items-center gap-1 bg-amber-100 dark:bg-amber-900/30 px-3 py-1 rounded-full">
            <span className="material-symbols-outlined text-[18px] text-amber-600 dark:text-amber-400">monetization_on</span>
            <span className="text-sm font-bold text-amber-600 dark:text-amber-400">{coins}</span>
          </div>
        </div>

        {refreshing && !loading && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">Updating tasks...</p>
        )}

        {/* Progress */}
        <div className="bg-white dark:bg-surface-dark rounded-lg p-3 border border-zinc-200 dark:border-white/10">
          <div className="flex justify-between mb-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">Tasks Completed</span>
            <span className="text-xs font-bold text-primary">{completedCount}/{tasks.length}</span>
          </div>
          <div className="w-full bg-zinc-200 dark:bg-white/10 rounded-full h-2 overflow-hidden">
            <div 
              className="bg-primary h-full transition-all duration-300"
              style={{ width: `${tasks.length > 0 ? (completedCount / tasks.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="mx-4 mt-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3">
          <p className="text-red-600 dark:text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Tasks List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {/* Daily Ad Task */}
        <div className="border rounded-xl p-4 transition-all bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 p-2 rounded-lg bg-zinc-100 dark:bg-white/10">
              <span className="material-symbols-outlined text-xl text-zinc-700 dark:text-zinc-300">play_circle</span>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-bold text-zinc-900 dark:text-white text-sm truncate">Daily Ad Reward</h3>
              <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1 line-clamp-2">
                Watch an ad to earn {adTaskReward} coins
              </p>
              <div className="flex items-center justify-between mt-3">
                <span className="inline-block bg-zinc-100 dark:bg-white/10 px-2 py-1 rounded text-xs text-zinc-600 dark:text-zinc-300 font-medium capitalize">
                  ad
                </span>
                <div className="flex items-center gap-1 text-primary font-bold">
                  <span className="text-sm">+{adTaskReward}</span>
                  <span className="text-xs">🪙</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                Daily limit: {adTaskInfo.remaining ?? adTaskDailyLimit} remaining
              </p>
            </div>
            <div className="flex-shrink-0">
              <button
                onClick={handleAdTaskReward}
                disabled={adTaskLoading}
                className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all transform ${
                  adTaskLoading
                    ? 'bg-zinc-200 dark:bg-white/10 text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                    : 'bg-primary hover:bg-[#0fd671] active:scale-95 text-[#0d1b14]'
                }`}
              >
                {adTaskLoading ? 'Loading' : 'Claim'}
              </button>
            </div>
          </div>
        </div>
        {tasks.length === 0 ? (
          <div className="flex items-center justify-center h-full text-center">
            <div>
              <span className="material-symbols-outlined text-5xl text-gray-600 mb-2 block">inbox</span>
              <p className="text-gray-400">No tasks available yet</p>
            </div>
          </div>
        ) : (
          tasks.map(task => (
            <div
              key={task._id}
              className={`border rounded-xl p-4 transition-all bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10 ${
                task.isCompleted ? 'opacity-60' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Icon */}
                <div className="flex-shrink-0 p-2 rounded-lg bg-zinc-100 dark:bg-white/10">
                  <span className="material-symbols-outlined text-xl text-zinc-700 dark:text-zinc-300">
                    {getTaskIcon(task.type)}
                  </span>
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-zinc-900 dark:text-white text-sm truncate">{task.title}</h3>
                  <p className="text-zinc-500 dark:text-zinc-400 text-xs mt-1 line-clamp-2">{task.description}</p>
                  
                  <div className="flex items-center justify-between mt-3">
                    <span className="inline-block bg-zinc-100 dark:bg-white/10 px-2 py-1 rounded text-xs text-zinc-600 dark:text-zinc-300 font-medium capitalize">
                      {task.type}
                    </span>
                    <div className="flex items-center gap-1 text-primary font-bold">
                      <span className="text-sm">+{task.reward}</span>
                      <span className="text-xs">🪙</span>
                    </div>
                  </div>
                </div>

                {/* Action Button */}
                <div className="flex-shrink-0">
                  {task.isCompleted ? (
                    <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2">
                      <span className="material-symbols-outlined text-green-600 dark:text-green-400 text-lg">check_circle</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => completeTask(task)}
                      disabled={claimingTaskId === task._id}
                      className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all transform ${
                        claimingTaskId === task._id
                          ? 'bg-zinc-200 dark:bg-white/10 text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                          : 'bg-primary hover:bg-[#0fd671] active:scale-95 text-[#0d1b14]'
                      }`}
                    >
                      {claimingTaskId === task._id ? (
                        <span className="flex items-center gap-1">
                          <span className="inline-block animate-spin text-xs">⏳</span>
                          Claim
                        </span>
                      ) : (
                        'Claim'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer Info */}
      {tasks.length > 0 && completedCount < tasks.length && (
        <div className="px-4 py-3 bg-white dark:bg-surface-dark border-t border-zinc-200 dark:border-white/10 text-center text-xs text-zinc-500 dark:text-zinc-400">
          Complete tasks to earn more coins!
        </div>
      )}
      {completedCount === tasks.length && tasks.length > 0 && (
        <div className="px-4 py-3 bg-green-50 dark:bg-green-900/20 border-t border-green-200 dark:border-green-800 text-center text-xs text-green-600 dark:text-green-400 font-semibold">
          🎉 All tasks completed! Great job!
        </div>
      )}
    </div>
  )
}

export default TasksScreen
