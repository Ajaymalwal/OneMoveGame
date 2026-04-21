import React, { useState, useEffect, useRef, useCallback } from 'react'
import { configAPI, leaderboardAPI } from '../../services/api'
import { getCachedUserData, getPendingDailyCoins, getScopedStorageKey } from '../../utils/persistence'
import TonIcon from '../TonIcon'

const LEADERBOARD_TAB_CACHE_KEY = 'leaderboardTabCacheV1'
const LEADERBOARD_TAB_CACHE_TTL_MS = 30 * 1000

const getCachedLeaderboardTab = (tab) => {
  try {
    const raw = localStorage.getItem(getScopedStorageKey(LEADERBOARD_TAB_CACHE_KEY))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const cached = parsed?.[tab]
    if (!cached?.timestamp) return null

    const isFresh = Date.now() - cached.timestamp < LEADERBOARD_TAB_CACHE_TTL_MS
    if (!isFresh) return null

    return cached
  } catch (error) {
    console.warn('Leaderboard tab cache read failed:', error)
    return null
  }
}

const setCachedLeaderboardTab = (tab, payload) => {
  try {
    const storageKey = getScopedStorageKey(LEADERBOARD_TAB_CACHE_KEY)
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : {}
    parsed[tab] = {
      ...payload,
      timestamp: Date.now()
    }
    localStorage.setItem(storageKey, JSON.stringify(parsed))
  } catch (error) {
    console.warn('Leaderboard tab cache write failed:', error)
  }
}

const LeaderboardScreen = ({ user, refreshKey = 0 }) => {
  const [activeTab, setActiveTab] = useState('daily')
  const [leaderboardData, setLeaderboardData] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [userRank, setUserRank] = useState(null)
  const [userGlobalPosition, setUserGlobalPosition] = useState(null)
  const [eligibility, setEligibility] = useState(null)
  const [leaderboardConfig, setLeaderboardConfig] = useState(null)
  const [entering, setEntering] = useState(false)
  const lastUserLevelRef = useRef(null)

  // Fetch leaderboard data
  const fetchLeaderboardData = useCallback(async ({ force = false } = {}) => {
    const cached = !force ? getCachedLeaderboardTab(activeTab) : null

    if (cached) {
      setLeaderboardData(cached.entries || [])
      setUserRank(cached.userRank || null)
      setUserGlobalPosition(cached.userGlobalPosition || null)
      if (cached.eligibility) setEligibility(cached.eligibility)
      if (cached.leaderboardConfig) setLeaderboardConfig(cached.leaderboardConfig)
      setLoading(false)
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    try {
      // Get current user
      const resolvedUser = user || getCachedUserData()
      setCurrentUser(resolvedUser)

      let eligibilityData = null
      let configData = null

      // Get eligibility data (only for weekly/monthly)
      if (activeTab !== 'daily') {
        try {
          const eligibilityResponse = await leaderboardAPI.getEligibility()
          eligibilityData = eligibilityResponse.data
          setEligibility(eligibilityData)
        } catch (error) {
          console.warn('Eligibility check failed:', error)
        }
      }

      try {
        const configResponse = await configAPI.getLeaderboards()
        configData = configResponse.data
        setLeaderboardConfig(configData)
      } catch (error) {
        console.warn('Leaderboard config load failed:', error)
      }

      // Get leaderboard data
      const response = await leaderboardAPI.getLeaderboard(activeTab)
      const data = response.data
      setLeaderboardData(data.entries || [])
      setUserRank(data.userRank || null)
      setUserGlobalPosition(data.userGlobalPosition || null)

      setCachedLeaderboardTab(activeTab, {
        entries: data.entries || [],
        userRank: data.userRank || null,
        userGlobalPosition: data.userGlobalPosition || null,
        eligibility: eligibilityData,
        leaderboardConfig: configData
      })
    } catch (error) {
      console.error('Error fetching leaderboard:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [activeTab, user])

  // Load data on tab change or refreshKey change
  useEffect(() => {
    fetchLeaderboardData()
  }, [activeTab, refreshKey, fetchLeaderboardData])

  // Detect level change and re-fetch eligibility
  useEffect(() => {
    if (!currentUser) return
    
    const currentLevel = currentUser.currentLevel
    if (lastUserLevelRef.current !== null && lastUserLevelRef.current !== currentLevel) {
      // Level changed, re-check eligibility
      if (activeTab !== 'daily') {
        try {
          leaderboardAPI.getEligibility().then((response) => {
            setEligibility(response.data)
          })
        } catch (error) {
          console.warn('Eligibility re-check failed:', error)
        }
      }
    }
    lastUserLevelRef.current = currentLevel
  }, [currentUser?.currentLevel, activeTab])

  const handleEnterLeaderboard = async () => {
    if (!eligibility) return

    const tabEligibility = eligibility[activeTab]
    if (!tabEligibility?.eligible) {
      alert(`Not eligible. Requirements: Level ${tabEligibility?.minLevel || '?'}, ${tabEligibility?.ticketsRequired || 0} tickets`)
      return
    }

    setEntering(true)
    try {
      const response = await leaderboardAPI.enterLeaderboard(activeTab)
      if (response.data?.success) {
        alert(`Successfully entered ${activeTab} leaderboard!`)
        // Refresh data
        const updatedEligibility = await leaderboardAPI.getEligibility()
        setEligibility(updatedEligibility.data)
        
        const leaderboardResponse = await leaderboardAPI.getLeaderboard(activeTab)
        setLeaderboardData(leaderboardResponse.data.entries || [])
        setUserRank(leaderboardResponse.data.userRank || null)
      }
    } catch (error) {
      console.error('Error entering leaderboard:', error)
      alert(error.response?.data?.message || `Failed to enter ${activeTab} leaderboard`)
    } finally {
      setEntering(false)
    }
  }

  const getTabTitle = () => {
    if (activeTab === 'daily') return "Today's Coins"
    if (activeTab === 'weekly') return 'This Week'
    if (activeTab === 'monthly') return 'This Month'
    return 'Leaderboard'
  }

  const getTabDescription = () => {
    if (activeTab === 'daily') return 'Daily net coins leaderboard'
    if (activeTab === 'weekly') return 'Weekly net coins leaderboard'
    if (activeTab === 'monthly') return 'Monthly net coins leaderboard'
    return ''
  }

  const formatRewardLabel = (reward) => {
    if (!reward) return 'No rewards for this position'
    const parts = []
    if (reward.coins) parts.push(`${reward.coins} coins`)
    if (reward.tickets) parts.push(`${reward.tickets} tickets`)
    if (reward.ton) parts.push(`${reward.ton} TON`)
    if (parts.length === 0) return 'No rewards for this position'
    return `Reward: ${parts.join(' + ')}`
  }

  const RewardLabel = ({ reward }) => {
    if (!reward) {
      return <span>No rewards for this position</span>
    }

    return (
      <span className="inline-flex items-center flex-wrap gap-1">
        {reward.coins ? <span>{reward.coins} coins</span> : null}
        {reward.coins && (reward.tickets || reward.ton) ? <span>+</span> : null}
        {reward.tickets ? <span>{reward.tickets} tickets</span> : null}
        {reward.tickets && reward.ton ? <span>+</span> : null}
        {reward.ton ? (
          <span className="inline-flex items-center gap-1">
            <TonIcon className="w-3 h-3 text-emerald-500" />
            {reward.ton} TON
          </span>
        ) : null}
      </span>
    )
  }

  const pendingDailyCoins = activeTab === 'daily' ? getPendingDailyCoins() : 0

  const getDailyReward = (rank, total) => {
    const rewards = leaderboardConfig?.daily?.rewards
    if (!rewards || !rank || !total) return null

    const top1Count = Math.max(1, Math.ceil(total * 0.01))
    const top3Count = Math.max(top1Count, Math.ceil(total * 0.03))
    const top10Count = Math.max(top3Count, Math.ceil(total * 0.10))

    if (rank <= top1Count) {
      return { coins: rewards.top1Coins, tickets: rewards.top1Tickets }
    }
    if (rank <= top3Count) {
      return { coins: rewards.top3Coins, tickets: rewards.top3Tickets }
    }
    if (rank <= top10Count) {
      return { coins: rewards.top10Coins }
    }
    return null
  }

  const getWeeklyReward = (rank) => {
    const rewards = leaderboardConfig?.weekly?.rewards
    if (!rewards || !rank) return null
    if (rank === 1) return { ton: rewards.rank1Ton }
    if (rank >= 2 && rank <= 5) return { coins: rewards.rank2to5Coins }
    return null
  }

  const getMonthlyReward = (rank) => {
    const rewards = leaderboardConfig?.monthly?.rewards
    if (!rewards || !rank) return null
    if (rank === 1) return { ton: rewards.rank1Ton }
    if (rank >= 2 && rank <= 3) return { coins: rewards.rank2to3Coins }
    return null
  }

  const getRewardForRank = (rank, total) => {
    if (activeTab === 'daily') return getDailyReward(rank, total)
    if (activeTab === 'weekly') return getWeeklyReward(rank)
    if (activeTab === 'monthly') return getMonthlyReward(rank)
    return null
  }

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
      {/* Header */}
      <header className="px-6 pt-6 pb-4 z-10">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">Leaderboard</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">{getTabTitle()}</p>
          </div>
          <div className="flex items-center gap-2">
            {refreshing && !loading && (
              <span className="material-symbols-outlined animate-spin text-primary text-[18px]">sync</span>
            )}
            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 dark:bg-primary/5">
              <span className="material-symbols-outlined text-primary text-[24px]">trending_up</span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setActiveTab('daily')}
            className={`flex-1 py-2 px-4 rounded-xl font-bold transition-colors ${
              activeTab === 'daily'
                ? 'bg-primary text-zinc-900'
                : 'bg-white dark:bg-surface-dark text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/10'
            }`}
          >
            Daily
          </button>
          <button
            onClick={() => setActiveTab('weekly')}
            className={`flex-1 py-2 px-4 rounded-xl font-bold transition-colors ${
              activeTab === 'weekly'
                ? 'bg-primary text-zinc-900'
                : 'bg-white dark:bg-surface-dark text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/10'
            }`}
          >
            Weekly
          </button>
          <button
            onClick={() => setActiveTab('monthly')}
            className={`flex-1 py-2 px-4 rounded-xl font-bold transition-colors ${
              activeTab === 'monthly'
                ? 'bg-primary text-zinc-900'
                : 'bg-white dark:bg-surface-dark text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-white/10'
            }`}
          >
            Monthly
          </button>
        </div>

        {/* Eligibility & Entry */}
        {activeTab !== 'daily' && eligibility && (
          <div className="mb-4">
            {eligibility[activeTab]?.eligible ? (
              userRank ? (
                <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-200 dark:border-green-700/30">
                  <p className="text-sm font-bold text-green-700 dark:text-green-400">
                    ✓ Entered
                  </p>
                  <p className="text-xs text-green-600 dark:text-green-500 mt-1">
                    Current rank: #{userRank.rank}
                  </p>
                </div>
              ) : (
                <button
                  onClick={handleEnterLeaderboard}
                  disabled={entering}
                  className="w-full py-3 bg-primary text-zinc-900 font-bold rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {entering ? 'Entering...' : `Enter • ${eligibility[activeTab]?.ticketsRequired || 0} 🎫`}
                </button>
              )
            ) : currentUser && currentUser.currentLevel >= eligibility[activeTab]?.minLevel ? (
              // User reached level requirement but needs tickets
              <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-700/30">
                <p className="text-sm font-bold text-blue-700 dark:text-blue-400">
                  ✓ Unlocked
                </p>
                <p className="text-xs text-blue-600 dark:text-blue-500 mt-1">
                  Level {eligibility[activeTab]?.minLevel || '?'} reached • {eligibility[activeTab]?.ticketsRequired || 0} 🎫 required
                </p>
              </div>
            ) : (
              // User has not reached level yet
              <div className="p-4 bg-zinc-100 dark:bg-white/5 rounded-xl border border-zinc-200 dark:border-white/10">
                <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                  🔒 Locked
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                  Level {eligibility[activeTab]?.minLevel || '?'} required • {eligibility[activeTab]?.ticketsRequired || 0} 🎫 required
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-2">
                  Progress: Level {currentUser?.currentLevel || 1} / {eligibility[activeTab]?.minLevel || '?'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Description */}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{getTabDescription()}</p>
      </header>

      {/* Leaderboard List */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="flex justify-center py-8">
            <span className="material-symbols-outlined animate-spin text-3xl text-primary">sync</span>
          </div>
        ) : leaderboardData.length === 0 ? (
          <div className="text-center py-10 text-zinc-500">
            <p>No coins yet today.</p>
            <p className="text-sm">Be the first!</p>
          </div>
        ) : (
          <div className="space-y-2">
            {leaderboardData.map((player, index) => (
              <div
                key={player.userId || player.rank || index}
                className={`flex items-center gap-4 p-4 rounded-2xl border transition-all ${currentUser && player.userId === currentUser._id
                    ? 'bg-primary/10 border-primary/50'
                    : 'bg-white dark:bg-surface-dark border-zinc-100 dark:border-white/5'
                  }`}
              >
                {/* Rank */}
                <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-white/10 font-bold text-sm">
                  {player.rank <= 3 ? (
                    <span className="text-lg">
                      {player.rank === 1 ? '🥇' : player.rank === 2 ? '🥈' : '🥉'}
                    </span>
                  ) : (
                    <span className="text-zinc-600 dark:text-zinc-400">{player.rank}</span>
                  )}
                </div>

                {/* Avatar & Name */}
                <div className="flex-1 flex items-center gap-3">
                  {currentUser && player.userId === currentUser._id ? (
                    currentUser.telegramPhotoUrl ? (
                      <img
                        src={currentUser.telegramPhotoUrl}
                        alt="Avatar"
                        className="w-8 h-8 rounded-full object-cover border border-zinc-200 dark:border-white/10"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-white/10 flex items-center justify-center text-[12px] font-bold text-zinc-600 dark:text-zinc-300">
                        You
                      </div>
                    )
                  ) : null}
                  <div>
                    <p className="font-bold text-zinc-900 dark:text-white truncate">
                      {player.username}
                      {currentUser && player.userId === currentUser._id && ' (You)'}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>Level {player.level}</span>
                      <span>•</span>
                      <span className="flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                        <span className="material-symbols-outlined text-[12px]">monetization_on</span>
                        {player.userCoins ?? 0}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                      <RewardLabel reward={getRewardForRank(player.rank, leaderboardData.length)} />
                    </p>
                  </div>
                </div>

                {/* Coins */}
                <div className="min-w-[72px] text-right tabular-nums">
                  <div className="flex items-center gap-1 font-mono font-bold text-primary">
                    <span className="material-symbols-outlined text-[16px]">monetization_on</span>
                    {(() => {
                      const baseCoins = player.coins ?? 0
                      if (currentUser && player.userId === currentUser._id) {
                        return baseCoins + pendingDailyCoins
                      }
                      return baseCoins
                    })().toLocaleString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Your Position (always show) */}
        {(userRank || userGlobalPosition || pendingDailyCoins > 0) && (
          <div className="mt-8 pt-4 border-t border-zinc-200 dark:border-white/10">
            <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-3">Your Position</p>
            <div className="flex items-center gap-4 p-4 rounded-2xl border transition-all bg-primary/10 dark:bg-primary/5 border-primary/30 dark:border-primary/20">
              {/* Rank */}
              <div className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-full bg-zinc-100 dark:bg-white/10 font-bold text-sm">
                <span className="text-zinc-600 dark:text-zinc-400">
                  {userRank?.rank ?? userGlobalPosition?.rank ?? '—'}
                </span>
              </div>

              {/* Avatar & Name */}
              <div className="flex-1 flex items-center gap-3">
                {currentUser?.telegramPhotoUrl ? (
                  <img
                    src={currentUser.telegramPhotoUrl}
                    alt="Avatar"
                    className="w-8 h-8 rounded-full object-cover border border-zinc-200 dark:border-white/10"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-white/10 flex items-center justify-center text-[12px] font-bold text-zinc-600 dark:text-zinc-300">
                    You
                  </div>
                )}
                <div>
                  <p className="font-bold text-zinc-900 dark:text-white truncate">
                    {userRank?.username || userGlobalPosition?.username || currentUser?.username || 'You'}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>Level {userRank?.level || userGlobalPosition?.level || currentUser?.currentLevel || 1}</span>
                    <span>•</span>
                    <span className="flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                      <span className="material-symbols-outlined text-[12px]">monetization_on</span>
                      {userRank?.userCoins ?? userGlobalPosition?.userCoins ?? currentUser?.coins ?? 0}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    {userRank
                      ? <RewardLabel reward={getRewardForRank(userRank.rank, leaderboardData.length)} />
                      : userGlobalPosition
                      ? <span className="inline-flex items-center gap-1">Global position: <RewardLabel reward={getRewardForRank(userGlobalPosition.rank, leaderboardData.length)} /></span>
                      : activeTab === 'daily' ? 'Play to earn coins' : 'Not entered yet'
                    }
                  </p>
                </div>
              </div>

              {/* Coins */}
              <div className="min-w-[72px] text-right tabular-nums">
                <div className="flex items-center gap-1 font-mono font-bold text-primary">
                  <span className="material-symbols-outlined text-[16px]">monetization_on</span>
                  {((userRank?.coins ?? userGlobalPosition?.coins ?? 0) + pendingDailyCoins).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default LeaderboardScreen
