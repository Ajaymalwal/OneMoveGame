import React, { useState, useEffect } from 'react'
import { userAPI } from '../../services/api'
import { showRewardedAd } from '../../services/ads'
import { shareTextWithApps } from '../../services/telegram'
import { getScopedStorageKey } from '../../utils/persistence'
import TonIcon from '../TonIcon'

const TASKS_SCREEN_CACHE_KEY = 'tasksScreenCacheV1'
const TASKS_SCREEN_CACHE_TTL_MS = 60 * 1000

const getCachedTasksScreen = () => {
  try {
    const raw = localStorage.getItem(getScopedStorageKey(TASKS_SCREEN_CACHE_KEY))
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

const setCachedTasksScreen = ({ tasks, completedCount, adTaskInfo, dailyActiveInfo, referralRewards }) => {
  try {
    localStorage.setItem(getScopedStorageKey(TASKS_SCREEN_CACHE_KEY), JSON.stringify({
      tasks,
      completedCount,
      adTaskInfo,
      dailyActiveInfo,
      referralRewards,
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
  const [dailyActiveInfo, setDailyActiveInfo] = useState(cached?.dailyActiveInfo || null)
  const [referralRewards, setReferralRewards] = useState(cached?.referralRewards || null)
  const [referralInfo, setReferralInfo] = useState(null)
  const [adTaskLoading, setAdTaskLoading] = useState(false)
  const [dailyActiveLoading, setDailyActiveLoading] = useState(false)
  const [miniAppConfirmation, setMiniAppConfirmation] = useState(null)

  const adTaskReward = config?.rewards?.adTaskRewardCoins ?? 10
  const adTaskDailyLimit = config?.limits?.adTaskDailyLimit ?? 5

  useEffect(() => {
    fetchTasks({ background: true })
    fetchAdStatus()
    fetchDailyActiveStatus()
    fetchReferralRewards()
    fetchReferralInfo()
  }, [])

  useEffect(() => {
    if (!miniAppConfirmation?.taskId) return undefined

    const refreshAfterBotConfirmation = async () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return

      try {
        const [profileResponse] = await Promise.all([
          userAPI.getProfile(),
          fetchTasks({ background: true })
        ])
        if (profileResponse?.data?.coins !== undefined) {
          onCoinsChange(profileResponse.data.coins)
        }
      } catch (err) {
        console.warn('Error refreshing mini app task confirmation:', err)
      }
    }

    window.addEventListener('focus', refreshAfterBotConfirmation)
    document.addEventListener('visibilitychange', refreshAfterBotConfirmation)

    return () => {
      window.removeEventListener('focus', refreshAfterBotConfirmation)
      document.removeEventListener('visibilitychange', refreshAfterBotConfirmation)
    }
  }, [miniAppConfirmation?.taskId])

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

      if (
        miniAppConfirmation?.taskId &&
        response.data.some(t => t._id === miniAppConfirmation.taskId && t.isCompleted)
      ) {
        setMiniAppConfirmation(null)
      }

      setCachedTasksScreen({
        tasks: response.data,
        completedCount: completed,
        adTaskInfo,
        dailyActiveInfo,
        referralRewards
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
          adTaskInfo: nextAdTaskInfo,
          dailyActiveInfo,
          referralRewards
        })
      }
    } catch (err) {
      console.warn('Error fetching ad task status:', err)
    }
  }

  const fetchDailyActiveStatus = async () => {
    try {
      const response = await userAPI.getDailyActiveStatus()
      if (response?.data) {
        setDailyActiveInfo(response.data)
        setCachedTasksScreen({
          tasks,
          completedCount,
          adTaskInfo,
          dailyActiveInfo: response.data,
          referralRewards
        })
      }
    } catch (err) {
      console.warn('Error fetching daily active status:', err)
    }
  }

  const fetchReferralRewards = async () => {
    try {
      const response = await userAPI.getReferralRewards()
      if (response?.data) {
        setReferralRewards(response.data)
        setCachedTasksScreen({
          tasks,
          completedCount,
          adTaskInfo,
          dailyActiveInfo,
          referralRewards: response.data
        })
      }
    } catch (err) {
      console.warn('Error fetching referral rewards:', err)
    }
  }

  const fetchReferralInfo = async () => {
    try {
      const response = await userAPI.getReferralInfo()
      if (response?.data) {
        setReferralInfo(response.data)
      }
    } catch (err) {
      console.warn('Error fetching referral info:', err)
    }
  }

  const getReferralShareUrl = () => {
    if (!referralInfo?.referralCode) return ''
    const botUsernameRaw = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'onemovegamebot'
    const botUsername = botUsernameRaw.replace('@', '')
    return `https://t.me/${botUsername}?startapp=ref_${encodeURIComponent(referralInfo.referralCode)}`
  }

  const getMiniAppTaskBotUrl = (taskId) => {
    const botUsernameRaw = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'onemovegamebot'
    const botUsername = botUsernameRaw.replace('@', '')
    return `https://t.me/${botUsername}?start=miniapp_task_${encodeURIComponent(taskId)}`
  }

  const handleCopyReferralLink = async () => {
    const shareUrl = getReferralShareUrl()
    if (!shareUrl) return

    try {
      await navigator.clipboard.writeText(shareUrl)
      alert('Referral link copied!')
    } catch (err) {
      console.error('Copy referral link failed:', err)
      setError('Failed to copy referral link')
    }
  }

  const handleShareReferral = async () => {
    const shareUrl = getReferralShareUrl()
    if (!shareUrl) return

    const shareText = `Join One Move Game using my referral link and get started with TON rewards!`
    try {
      await shareTextWithApps({ text: shareText, url: shareUrl })
    } catch (err) {
      console.error('Share referral failed:', err)
      setError('Sharing failed')
    }
  }

  const handleAdTaskReward = async () => {
    setAdTaskLoading(true)
    setError(null)
    try {
      await showRewardedAd({ requestVar: 'tasks_ad_reward' })

      if (import.meta.env.PROD) {
        alert('Ad watched. Reward will be added shortly.')
        setTimeout(async () => {
          try {
            const [profileResponse] = await Promise.all([
              userAPI.getProfile(),
              fetchAdStatus()
            ])
            if (profileResponse?.data?.coins !== undefined) {
              onCoinsChange(profileResponse.data.coins)
            }
          } catch (refreshError) {
            console.warn('Error refreshing ad reward status:', refreshError)
          }
        }, 2500)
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
          adTaskInfo: nextAdTaskInfo,
          dailyActiveInfo
        })
        alert(`You earned ${response.data.rewardEarned} coins!`)
      }
    } catch (err) {
      console.error('Error claiming ad task reward:', err)
      setError(err.response?.data?.message || err.message || 'Ad reward failed')
    } finally {
      setAdTaskLoading(false)
    }
  }

  const completeTask = async (task) => {
    if (task.isCompleted) {
      return
    }

    if (task.type === 'miniapp') {
      if (miniAppConfirmation?.taskId === task._id) {
        if (miniAppConfirmation.botUrl) {
          window.open(miniAppConfirmation.botUrl, '_blank')
        } else {
          alert('Send the referral link and screenshot from that mini app to the One Move Game Telegram bot. Admin will approve the reward.')
        }
        return
      }

      setClaimingTaskId(task._id)
      setError(null)
      try {
        const response = await userAPI.requestMiniAppTaskConfirmation(task._id)
        setMiniAppConfirmation({
          taskId: task._id,
          botUrl: response.data?.botUrl || getMiniAppTaskBotUrl(task._id)
        })

        if (task.miniappUrl) {
          window.open(task.miniappUrl, '_blank')
        }

        alert('Mini app task opened. Copy your referral link there, then tap "Send Proof" and send the link plus a screenshot to the Telegram bot. Admin will approve the reward.')
      } catch (err) {
        console.error('Error requesting mini app confirmation:', err)
        setError(err.response?.data?.message || 'Failed to start mini app confirmation')
      } finally {
        setClaimingTaskId(null)
      }
      return
    }

    setClaimingTaskId(task._id)
    try {
      // Handle different task types
      if (task.type === 'channel' && task.channelUsername) {
        // Open Telegram channel - support both username and full links
        const link = task.channelUsername.startsWith('http') ? task.channelUsername : `https://t.me/${task.channelUsername.replace(/^@/, '')}`
        window.open(link, '_blank')
      } else if (task.type === 'group' && task.groupUsername) {
        // Open Telegram group - support both username and full links
        const link = task.groupUsername.startsWith('http') ? task.groupUsername : `https://t.me/${task.groupUsername.replace(/^@/, '')}`
        window.open(link, '_blank')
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
                adTaskInfo,
                dailyActiveInfo
              })
              return nextCompletedCount
            })

            // Show success message
            const currencySymbol = response.data.rewardCurrency === 'ton' ? '💎' : response.data.rewardCurrency === 'tickets' ? '🎫' : '🪙'
            const currencyName = response.data.rewardCurrency === 'ton' ? 'TON' : response.data.rewardCurrency === 'tickets' ? 'tickets' : 'coins'
            alert(`🎉 Task completed!\nYou earned ${response.data.rewardEarned} ${currencyName} ${currencySymbol}`)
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

  const handleClaimDailyActive = async () => {
    if (!dailyActiveInfo?.canClaim || dailyActiveLoading) return
    setDailyActiveLoading(true)
    setError(null)
    try {
      const response = await userAPI.claimDailyActiveReward()
      if (response?.data?.success) {
        if (typeof response.data.coins === 'number') {
          onCoinsChange(response.data.coins)
        }
        if (response.data.dailyActive) {
          setDailyActiveInfo(response.data.dailyActive)
          setCachedTasksScreen({
            tasks,
            completedCount,
            adTaskInfo,
            dailyActiveInfo: response.data.dailyActive
          })
        }
        alert(
          response.data.rewardAmount > 0
            ? `🎉 Day ${response.data.day} claimed: +${response.data.rewardAmount} ${response.data.rewardType === 'ton' ? 'TON' : 'coins'}`
            : '✅ Day 1 mapped to first-game bonus already credited'
        )
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to claim daily active reward')
    } finally {
      setDailyActiveLoading(false)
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
        {dailyActiveInfo && (
          <div className="border rounded-xl p-4 transition-all bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-bold text-zinc-900 dark:text-white text-sm">Daily Active Line</h3>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">Day {dailyActiveInfo.nextDay}</span>
            </div>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
              Win at least 1 game today, then click to unlock today reward.
            </p>

            <div className="grid grid-cols-7 gap-1 mb-3">
              {Array.from({ length: 7 }).map((_, idx) => {
                const day = idx + 1
                const isClaimed = day <= (dailyActiveInfo.streakDay || 0)
                const isCurrent = day === dailyActiveInfo.nextDay
                const isLocked = day > dailyActiveInfo.nextDay
                const isTonDay = day % 2 === 1

                return (
                  <button
                    key={day}
                    onClick={() => isCurrent && dailyActiveInfo.canClaim && handleClaimDailyActive()}
                    disabled={!isCurrent || !dailyActiveInfo.canClaim || dailyActiveLoading}
                    className={`rounded-lg border px-1 py-2 text-center ${
                      isClaimed
                        ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                        : isCurrent
                        ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800'
                        : 'bg-zinc-50 dark:bg-white/5 border-zinc-200 dark:border-white/10'
                    } ${isLocked ? 'opacity-50' : ''}`}
                  >
                    <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">D{day}</div>
                    {isTonDay ? (
                      <TonIcon className="w-4 h-4 mx-auto text-amber-500" />
                    ) : (
                      <span className="material-symbols-outlined text-sm text-fuchsia-500">redeem</span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {dailyActiveInfo.rewardType === 'ton' ? (
                  <TonIcon className="w-5 h-5 text-amber-500" />
                ) : (
                  <span className="material-symbols-outlined text-fuchsia-500">redeem</span>
                )}
                <span>
                  {dailyActiveInfo.rewardType === 'ton'
                    ? `+${dailyActiveInfo.rewardAmount} TON`
                    : `+${dailyActiveInfo.rewardAmount} coins`}
                </span>
              </div>
              <button
                onClick={handleClaimDailyActive}
                disabled={!dailyActiveInfo.canClaim || dailyActiveLoading}
                className={`px-4 py-2 rounded-lg font-semibold text-sm transition-all transform ${
                  !dailyActiveInfo.canClaim || dailyActiveLoading
                    ? 'bg-zinc-200 dark:bg-white/10 text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                    : 'bg-primary hover:bg-[#0fd671] active:scale-95 text-[#0d1b14]'
                }`}
              >
                {dailyActiveLoading ? 'Unlocking...' : dailyActiveInfo.canClaim ? 'Unlock Today' : dailyActiveInfo.wonToday ? 'Already Claimed' : 'Win First'}
              </button>
            </div>
          </div>
        )}

        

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
                  {miniAppConfirmation?.taskId === task._id && (
                    <p className="text-primary text-xs mt-2 font-semibold">
                      Referral link and screenshot required in Telegram bot before admin approval.
                    </p>
                  )}
                  
                  <div className="flex items-center justify-between mt-3">
                    <span className="inline-block bg-zinc-100 dark:bg-white/10 px-2 py-1 rounded text-xs text-zinc-600 dark:text-zinc-300 font-medium capitalize">
                      {task.type}
                    </span>
                    <div className="flex items-center gap-1 text-primary font-bold">
                      <span className="text-sm">+{task.reward}</span>
                      <span className="text-xs">
                        {task.rewardCurrency === 'ton' ? '💎' : task.rewardCurrency === 'tickets' ? '🎫' : '🪙'}
                      </span>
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
                        miniAppConfirmation?.taskId === task._id ? 'Send Proof' : 'Claim'
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}

        {/* Referral Rewards */}
        {referralRewards && {/*referralRewards.totalReferrals > 0*/} && (
          <div className="border rounded-xl p-4 transition-all bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-zinc-900 dark:text-white text-sm">Referral Rewards</h3>
              <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
                <TonIcon className="w-3 h-3 inline mr-1" />
                {referralRewards.totalTonEarned.toFixed(2)} TON
              </span>
            </div>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Your Referral Link</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex-1 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-semibold text-xs break-all">
                {getReferralShareUrl() || 'Loading...'}
              </div>
              <button
                onClick={handleCopyReferralLink}
                className="px-3 py-2 rounded-xl bg-primary text-zinc-900 font-bold"
              >
                Copy
              </button>
            </div>
            <button
              onClick={handleShareReferral}
              className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 py-2 text-sm font-semibold text-primary hover:bg-primary/15 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">ios_share</span>
              Share with friends
            </button>

            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3">
              Earn TON when your friends complete their first level
            </p>

            <div className="grid grid-cols-3 gap-2 mb-3">
              {referralRewards.referrals.map((ref) => {
                const isCompleted = ref.hasCompletedFirstLevel
                const isPending = ref.referralNumber <= 3
                const isClaimed = ref.isClaimed
                return (
                  <button
                    key={ref.referralNumber}
                    className={`rounded-lg border px-2 py-2 text-center transition-all ${
                      isCompleted
                        ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                        : 'bg-zinc-50 dark:bg-white/5 border-zinc-200 dark:border-white/10'
                    }`}
                  >
                    <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                      Ref {ref.referralNumber}
                    </div>
                    {ref.isGiftUnlocked && !isPending ? (
                      <span className="material-symbols-outlined text-base">card_giftcard</span>
                    ) : (
                      <div className="flex items-center justify-center">
                        <TonIcon className="w-4 h-4 text-amber-500" />
                      </div>
                    )}
                    <div className="text-[9px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                      {ref.tonReward ? `+${ref.tonReward}` : '0'}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/10">
                <p className="text-zinc-600 dark:text-zinc-400">Total Referrals</p>
                <p className="font-bold text-zinc-900 dark:text-white">{referralRewards.totalReferrals}</p>
              </div>
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-900/20">
                <p className="text-amber-700 dark:text-amber-400">Pending TON</p>
                <p className="font-bold text-amber-600 dark:text-amber-400">{referralRewards.tonPending.toFixed(2)}</p>
              </div>
            </div>
            <p className="text-xs text-blue-600 dark:text-blue-300 mt-3 flex items-center gap-1.5">
              <TonIcon className="w-4 h-4 text-amber-500" />
              Your friend gets up to 0.04 TON and you get 0.01 to 0.05 TON.
            </p>
            <p className="text-xs text-blue-600 dark:text-blue-300 mt-1 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm">card_giftcard</span>
              Gift icon starts from 4th referral and above.
            </p>
          </div>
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
