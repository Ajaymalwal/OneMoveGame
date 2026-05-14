import React, { useState, useEffect } from 'react'
import { userAPI } from '../../services/api'
import { getCachedUserData, getLocalGameStats } from '../../utils/persistence'
import { shareTextWithApps } from '../../services/telegram'
import {
  connectTonWallet,
  disconnectTonWallet,
  getConnectedTonWallet,
  onTonWalletChange
} from '../../services/tonConnect'
import TonIcon from '../TonIcon'

const ProfileScreen = ({ coins, onHelpClick, onAdminClick, user, config, refreshKey = 0 }) => {
  const cachedUser = user || getCachedUserData()
  const localStats = getLocalGameStats()
  const localTotalGames = localStats?.totalGames || 0
  const localWins = localStats?.wins || 0
  const localWinRate = localTotalGames > 0 ? Math.round((localWins / localTotalGames) * 100) : 0

  const [displayName, setDisplayName] = useState(
    cachedUser?.telegramUsername || cachedUser?.telegramFirstName || cachedUser?.username || 'Player'
  )
  const [loading, setLoading] = useState(!cachedUser)
  const [refreshing, setRefreshing] = useState(false)
  const [referralInfo, setReferralInfo] = useState(null)
  const [referralRewards, setReferralRewards] = useState(null)
  const [tonWalletAddress, setTonWalletAddress] = useState(null)
  const [tonConnecting, setTonConnecting] = useState(false)
  const [stats, setStats] = useState({
    level: cachedUser?.currentLevel || 1,
    totalGames: localTotalGames,
    wins: localWins,
    winRate: localWinRate,
    bestStreak: cachedUser?.dailyPuzzleStats?.bestStreak || 0,
    totalCoins: cachedUser?.coins ?? coins,
    tickets: cachedUser?.tickets || 0,
    tonBalance: cachedUser?.tonBalance || 0,
    tonPending: cachedUser?.tonPending || 0,
    achievements: 0,
  })
  const [achievements, setAchievements] = useState([])
  const [achievementStats, setAchievementStats] = useState({ totalUnlocked: 0, totalAvailable: 0 })
  const [showAllAchievements, setShowAllAchievements] = useState(false)
  const [focusedAchievement, setFocusedAchievement] = useState(null)
  const [earningHistory, setEarningHistory] = useState([])
  const [isAdmin, setIsAdmin] = useState(Boolean(cachedUser?.isAdmin))

  useEffect(() => {
    const fetchProfileData = async () => {
      const cachedSnapshot = user || getCachedUserData()
      try {
        if (!cachedSnapshot) {
          setLoading(true)
        } else {
          setRefreshing(true)
        }

        const [statsResponse, profileResponse, referralResponse, achievementsResponse, referralRewardsResponse, earningsResponse] = await Promise.all([
          userAPI.getStats(),
          userAPI.getProfile(),
          userAPI.getReferralInfo(),
          userAPI.getAchievements(),
          userAPI.getReferralRewards().catch(() => ({ data: null })),
          userAPI.getEarningHistory(30).catch(() => ({ data: { items: [] } }))
        ])

        const statsData = statsResponse.data
        const profileData = profileResponse.data

        setStats({
          level: statsData.currentLevel || 1,
          totalGames: statsData.totalGamesPlayed || 0,
          wins: statsData.totalWins || 0,
          winRate: statsData.winRate || 0,
          bestStreak: profileData.dailyPuzzleStats?.bestStreak || 0,
          totalCoins: profileData.coins || 0,
          tickets: profileData.tickets || 0,
          tonBalance: profileData.tonBalance || 0,
          tonPending: profileData.tonPending || 0,
          achievements: achievementsResponse?.data?.totalUnlocked || 0,
        })

        if (achievementsResponse?.data) {
          setAchievements(achievementsResponse.data.achievements || [])
          setAchievementStats({
            totalUnlocked: achievementsResponse.data.totalUnlocked || 0,
            totalAvailable: achievementsResponse.data.totalAvailable || 0
          })
        }

        const nextDisplayName =
          profileData.telegramUsername ||
          profileData.telegramFirstName ||
          profileData.username ||
          'Player'
        setDisplayName(nextDisplayName)
        setTonWalletAddress(profileData.tonWalletAddress || null)
        setIsAdmin(Boolean(profileData.isAdmin))

        if (referralResponse?.data) {
          setReferralInfo(referralResponse.data)
        }

        if (referralRewardsResponse?.data) {
          setReferralRewards(referralRewardsResponse.data)
        }

        setEarningHistory(earningsResponse?.data?.items || [])
      } catch (error) {
        console.error('Error fetching profile data:', error)
        const cachedUser = cachedSnapshot
        const localStats = getLocalGameStats()
        const totalGames = localStats?.totalGames || 0
        const wins = localStats?.wins || 0
        const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0

        setStats(prev => ({
          ...prev,
          level: cachedUser?.currentLevel || prev.level,
          totalGames,
          wins,
          winRate,
          totalCoins: cachedUser?.coins ?? prev.totalCoins,
          tickets: cachedUser?.tickets ?? prev.tickets,
          tonBalance: cachedUser?.tonBalance ?? prev.tonBalance,
          tonPending: cachedUser?.tonPending ?? prev.tonPending
        }))
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    }

    fetchProfileData()
  }, [refreshKey])

  const getReferralShareUrl = () => {
    if (!referralInfo?.referralCode) return ''
    const botUsernameRaw = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'onemovegamebot'
    const botUsername = botUsernameRaw.replace('@', '')
    return `https://t.me/${botUsername}?startapp=ref_${encodeURIComponent(referralInfo.referralCode)}`
  }

  const handleCopyReferralCode = async () => {
    const shareUrl = getReferralShareUrl()
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      alert('Referral link copied!')
    } catch (error) {
      console.error('Failed to copy referral link:', error)
    }
  }

  useEffect(() => {
    const wallet = getConnectedTonWallet()
    if (wallet?.account?.address) {
      setTonWalletAddress(wallet.account.address)
    }

    const unsubscribe = onTonWalletChange(async (nextWallet) => {
      const address = nextWallet?.account?.address || null
      setTonWalletAddress(address)

      if (address) {
        try {
          await userAPI.linkTonWallet(address, nextWallet?.device?.appName)
        } catch (error) {
          console.error('Failed to link TON wallet:', error)
        }
      }
    })

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [])

  const handleTonConnect = async () => {
    setTonConnecting(true)
    try {
      await connectTonWallet()
    } catch (error) {
      console.error('TON wallet connect failed:', error)
      alert('Wallet connection failed. Please try again.')
    } finally {
      setTonConnecting(false)
    }
  }

  const handleTonDisconnect = async () => {
    setTonConnecting(true)
    try {
      await disconnectTonWallet()
      await userAPI.unlinkTonWallet()
      setTonWalletAddress(null)
    } catch (error) {
      console.error('TON wallet disconnect failed:', error)
      alert('Wallet disconnect failed. Please try again.')
    } finally {
      setTonConnecting(false)
    }
  }

  const handleShareReferral = async () => {
    if (!referralInfo?.referralCode) {
      alert('Referral code is not ready yet')
      return
    }

    const shareUrl = getReferralShareUrl()
    const shareText = `Join One Move Game! Use my referral link to get up to 0.04 TON.`

    try {
      await shareTextWithApps({ text: shareText, url: shareUrl })
    } catch (error) {
      console.error('Failed to share referral:', error)
      alert('Sharing failed. Please try again.')
    }
  }

  const formatAmount = (entry) => {
    const value = Number(entry.amount || 0)
    const amount = entry.currency === 'ton'
      ? value.toFixed(3).replace(/\.?0+$/, '')
      : value.toLocaleString()
    return `+${amount} ${entry.currency?.toUpperCase?.() || ''}`
  }

  const formatHistoryTime = (value) => {
    if (!value) return ''
    return new Date(value).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getCurrencyIcon = (currency) => {
    if (currency === 'ton') return <TonIcon className="w-4 h-4 text-emerald-500" />
    if (currency === 'tickets') return <span className="material-symbols-outlined text-[18px] text-blue-500">confirmation_number</span>
    if (currency === 'stars') return <span className="material-symbols-outlined text-[18px] text-purple-500">star</span>
    return <span className="material-symbols-outlined text-[18px] text-amber-500">monetization_on</span>
  }

  if (loading) {
    return (
      <div className="flex h-[100vh] items-center justify-center bg-background-light dark:bg-background-dark">
        <span className="material-symbols-outlined animate-spin text-4xl text-primary">sync</span>
      </div>
    )
  }

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
      {/* Header Background */}


      {/* Profile Content */}
      <div className="flex-1 overflow-y-auto px-6 pb-4 pt-20">
        {refreshing && (
          <div className="mb-3 text-center text-xs text-zinc-500 dark:text-zinc-400">Updating profile...</div>
        )}
        {/* Profile Card */}
        <div className="flex flex-col items-center -mt-12 mb-6">
          {/* Avatar */}
          <div className="flex items-center justify-center w-24 h-24 rounded-full bg-white dark:bg-surface-dark border-4 border-background-light dark:border-background-dark shadow-lg">
            {user?.telegramPhotoUrl ? (
              <img src={user.telegramPhotoUrl} alt="Avatar" className="w-full h-full rounded-full object-cover" />
            ) : (
              <span className="material-symbols-outlined text-[48px] text-primary">account_circle</span>
            )}
          </div>

          {/* Name */}
          <div className="text-center mt-4">
            <h2 className="text-2xl font-bold text-zinc-900 dark:text-white">{displayName}</h2>
          </div>
        </div>

        {/* Economy Display */}
        <div className="mb-6 grid grid-cols-3 gap-3">
          <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-2xl border-2 border-amber-200 dark:border-amber-700/30 flex flex-col items-center justify-center">
            <span className="material-symbols-outlined text-[32px] text-amber-500">monetization_on</span>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase mt-2">Coins</p>
            <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-300">{stats.totalCoins}</p>
          </div>
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border-2 border-blue-200 dark:border-blue-700/30 flex flex-col items-center justify-center">
            <span className="material-symbols-outlined text-[32px] text-blue-500">confirmation_number</span>
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase mt-2">Tickets</p>
            <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-300">{stats.tickets}</p>
          </div>
          <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-2xl border-2 border-emerald-200 dark:border-emerald-700/30 flex flex-col items-center justify-center">
            <TonIcon className="w-8 h-8 text-emerald-500" />
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase mt-2">TON</p>
            <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-300">{stats.tonBalance}</p>
            {stats.tonPending > 0 && (
              <p className="text-[10px] text-emerald-600/70 dark:text-emerald-400/70 mt-1">
                Pending: {stats.tonPending}
              </p>
            )}
          </div>
        </div>

        {/* TON Wallet */}
        <div className="mb-6 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">TON Wallet</p>
              <p className="text-sm text-zinc-900 dark:text-white mt-1">
                {tonWalletAddress
                  ? `${tonWalletAddress.slice(0, 6)}...${tonWalletAddress.slice(-6)}`
                  : 'Not connected'}
              </p>
            </div>
            {tonWalletAddress ? (
              <button
                onClick={handleTonDisconnect}
                disabled={tonConnecting}
                className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-white/10 text-zinc-800 dark:text-zinc-100 text-sm"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleTonConnect}
                disabled={tonConnecting}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-sm"
              >
                Connect
              </button>
            )}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2">
            Auto-withdraw triggers at {Number(import.meta.env.VITE_TON_WITHDRAW_THRESHOLD || 1)} TON.
          </p>
        </div>

        {/* Stats Grid */}
        <div className="mb-6 grid grid-cols-2 gap-3">
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Level</p>
            <p className="text-3xl font-bold text-zinc-900 dark:text-white mt-1">{stats.level}</p>
          </div>
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Games</p>
            <p className="text-3xl font-bold text-zinc-900 dark:text-white mt-1">{stats.totalGames}</p>
          </div>
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Win Rate</p>
            <p className="text-3xl font-bold text-primary mt-1">{stats.winRate}%</p>
          </div>
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Achievements</p>
            <p className="text-3xl font-bold text-purple-500 mt-1">{stats.achievements}</p>
          </div>
        </div>

        {/* Achievements */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-bold text-zinc-900 dark:text-white">Achievements</h3>
            <span className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">
              {achievementStats.totalUnlocked}/{achievementStats.totalAvailable}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(showAllAchievements ? achievements : achievements.slice(0, 12)).map((achievement, idx) => (
              <div
                key={achievement.id}
                className={`relative aspect-square flex flex-col items-center justify-center p-2 rounded-xl border-2 transition-all cursor-pointer group ${
                  achievement.unlocked
                    ? 'bg-primary/10 border-primary/30 dark:border-primary/20'
                    : 'bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10 opacity-40'
                }`}
                title={`${achievement.title}\n${achievement.description}\n${achievement.unlocked ? '✓ Unlocked' : `Progress: ${achievement.progress.percentage.toFixed(0)}%`}`}
                onClick={() => {
                  setFocusedAchievement((prev) =>
                    prev?.id === achievement.id ? null : achievement
                  )
                }}
              >
                <span className={`text-2xl group-hover:scale-110 transition-transform ${
                  achievement.unlocked ? '' : 'grayscale'
                }`}>{achievement.icon}</span>
                {achievement.unlocked && (
                  <div className="absolute top-1 right-1 w-2 h-2 bg-primary rounded-full"></div>
                )}
              </div>
            ))}
          </div>
          {focusedAchievement && (
            <div className="mt-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark p-3 text-sm text-zinc-700 dark:text-zinc-300">
              <div className="font-bold text-zinc-900 dark:text-white">{focusedAchievement.title}</div>
              <div className="mt-1">{focusedAchievement.description}</div>
              <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {focusedAchievement.unlocked
                  ? 'Unlocked'
                  : `Progress: ${focusedAchievement.progress.percentage.toFixed(0)}%`}
              </div>
            </div>
          )}
          {achievements.length === 26 && (
            <button
              className="w-full mt-3 py-2 text-sm font-semibold text-primary hover:text-primary/80 transition-colors"
              onClick={() => {
                setShowAllAchievements((prev) => {
                  const next = !prev
                  if (!next) {
                    setFocusedAchievement(null)
                  }
                  return next
                })
              }}
            >
              {showAllAchievements ? 'View Less' : `View All (${achievements.length})`}
            </button>
          )}
        </div>

        {/* Earning History */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-bold text-zinc-900 dark:text-white">Earning History</h3>
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{earningHistory.length}</span>
          </div>
          <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-surface-dark overflow-hidden">
            {earningHistory.length === 0 ? (
              <div className="p-4 text-sm text-zinc-500 dark:text-zinc-400">
                No earnings recorded yet.
              </div>
            ) : (
              earningHistory.slice(0, 8).map((entry, index) => (
                <div
                  key={entry.id || `${entry.source}-${entry.time}-${index}`}
                  className={`flex items-center gap-3 p-4 ${
                    index > 0 ? 'border-t border-zinc-100 dark:border-white/10' : ''
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 dark:bg-white/10">
                    {getCurrencyIcon(entry.currency)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">{entry.reason}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatHistoryTime(entry.time)}
                    </p>
                  </div>
                  <div className="text-right text-sm font-bold text-emerald-600 dark:text-emerald-300">
                    {formatAmount(entry)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Referral System */}
        <div className="mb-6">
          <h3 className="text-lg font-bold text-zinc-900 dark:text-white mb-3">Referral</h3>
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Your Referral Link</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex-1 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-semibold text-xs break-all">
                {getReferralShareUrl() || 'Loading...'}
              </div>
              <button
                onClick={handleCopyReferralCode}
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
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-white/10">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Referrals</p>
                <p className="text-lg font-bold text-zinc-900 dark:text-white">{referralInfo?.totalReferrals ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20">
                <p className="text-xs text-amber-700 dark:text-amber-400">TON Earned</p>
                <p className="text-lg font-bold text-amber-600 dark:text-amber-400">
                  <TonIcon className="w-4 h-4 inline mr-1" />
                  {referralRewards?.totalTonEarned?.toFixed(2) ?? '0.00'}
                </p>
              </div>
            </div>
            <div className="mt-4 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
              <p className="text-xs font-bold text-blue-700 dark:text-blue-300 mb-2">Referral Reward Structure</p>
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="text-center p-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">1st</div>
                  <div className="text-blue-700 dark:text-blue-300">0.01</div>
                </div>
                <div className="text-center p-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">2nd</div>
                  <div className="text-blue-700 dark:text-blue-300">0.02</div>
                </div>
                <div className="text-center p-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">3rd</div>
                  <div className="text-blue-700 dark:text-blue-300">0.05</div>
                </div>
                <div className="text-center p-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">4th+</div>
                  <span className="material-symbols-outlined text-base leading-none text-blue-700 dark:text-blue-300">card_giftcard</span>
                </div>
              </div>
              <p className="text-xs text-blue-600 dark:text-blue-300 mt-2 flex items-center gap-1.5">
                <TonIcon className="w-4 h-4 text-amber-500" />
                Your friend gets up to 0.04 TON and you get 0.01 to 0.05 TON.
              </p>
              
            </div>
            <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
              Share your referral link and invite friends to earn TON rewards.
            </div>
          </div>
        </div>

        {/* Settings Section */}
        <div className="space-y-2 mt-8">
          {isAdmin && (
            <button
              onClick={onAdminClick}
              className="w-full flex items-center gap-3 p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10 hover:border-primary/30 transition-colors"
            >
              <span className="material-symbols-outlined text-zinc-600 dark:text-zinc-400">admin_panel_settings</span>
              <span className="font-semibold text-zinc-900 dark:text-white">Admin Panel</span>
              <span className="material-symbols-outlined text-zinc-400 ml-auto">chevron_right</span>
            </button>
          )}
          <button
            onClick={onHelpClick}
            className="w-full flex items-center gap-3 p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10 hover:border-primary/30 transition-colors"
          >
            <span className="material-symbols-outlined text-zinc-600 dark:text-zinc-400">help</span>
            <span className="font-semibold text-zinc-900 dark:text-white">Help & Support</span>
            <span className="material-symbols-outlined text-zinc-400 ml-auto">chevron_right</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default ProfileScreen
