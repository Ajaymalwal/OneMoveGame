import React, { useState, useEffect } from 'react'
import { userAPI } from '../../services/api'
import { getCachedUserData, getLocalGameStats } from '../../utils/persistence'

const ProfileScreen = ({ coins, onLogoutClick, user, config, refreshKey = 0 }) => {
  const [editMode, setEditMode] = useState(false)
  const [userName, setUserName] = useState(user?.username || 'Player')
  const [loading, setLoading] = useState(true)
  const [referralInfo, setReferralInfo] = useState(null)
  const [referralCodeInput, setReferralCodeInput] = useState('')
  const [applyingReferral, setApplyingReferral] = useState(false)
  const [stats, setStats] = useState({
    level: 1,
    totalGames: 0,
    wins: 0,
    winRate: 0,
    bestStreak: 0,
    totalCoins: coins,
    tickets: 0,
    stars: 0,
    achievements: 0,
  })
  const [achievements, setAchievements] = useState([])
  const [achievementStats, setAchievementStats] = useState({ totalUnlocked: 0, totalAvailable: 0 })

  useEffect(() => {
    const fetchProfileData = async () => {
      try {
        setLoading(true)
        const [statsResponse, profileResponse, referralResponse, achievementsResponse] = await Promise.all([
          userAPI.getStats(),
          userAPI.getProfile(),
          userAPI.getReferralInfo(),
          userAPI.getAchievements()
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
          stars: profileData.stars || 0,
          achievements: achievementsResponse?.data?.totalUnlocked || 0,
        })

        if (achievementsResponse?.data) {
          setAchievements(achievementsResponse.data.achievements || [])
          setAchievementStats({
            totalUnlocked: achievementsResponse.data.totalUnlocked || 0,
            totalAvailable: achievementsResponse.data.totalAvailable || 0
          })
        }

        if (profileData.username) {
          setUserName(profileData.username)
        }

        if (referralResponse?.data) {
          setReferralInfo(referralResponse.data)
        }
      } catch (error) {
        console.error('Error fetching profile data:', error)
        const cachedUser = user || getCachedUserData()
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
          stars: cachedUser?.stars ?? prev.stars
        }))
      } finally {
        setLoading(false)
      }
    }

    fetchProfileData()
  }, [refreshKey])

  const handleSaveName = async () => {
    if (!userName.trim()) return

    try {
      await userAPI.updateProfile({ username: userName })
      setEditMode(false)
    } catch (error) {
      console.error('Error updating profile:', error)
      alert(error.response?.data?.message || 'Failed to update name')
    }
  }

  const handleCopyReferralCode = async () => {
    if (!referralInfo?.referralCode) return
    try {
      await navigator.clipboard.writeText(referralInfo.referralCode)
      alert('Referral code copied!')
    } catch (error) {
      console.error('Failed to copy referral code:', error)
    }
  }

  const handleApplyReferral = async () => {
    if (!referralCodeInput.trim()) return
    setApplyingReferral(true)
    try {
      const response = await userAPI.applyReferralCode(referralCodeInput.trim())
      if (response.data?.success) {
        setReferralCodeInput('')
        setReferralInfo(prev => prev ? { ...prev, referredBy: true } : prev)
        const profileResponse = await userAPI.getProfile()
        if (profileResponse?.data?.coins !== undefined) {
          setStats(prev => ({ ...prev, totalCoins: profileResponse.data.coins }))
        }
        alert(`Referral applied! You earned ${response.data.referredReward} coins.`)
      }
    } catch (error) {
      console.error('Error applying referral:', error)
      alert(error.response?.data?.message || 'Failed to apply referral code')
    } finally {
      setApplyingReferral(false)
    }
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
          {!editMode ? (
            <div className="text-center mt-4">
              <h2 className="text-2xl font-bold text-zinc-900 dark:text-white">{userName}</h2>
              <button
                onClick={() => setEditMode(true)}
                className="text-sm text-primary hover:text-primary/80 font-semibold mt-1 flex items-center gap-1 mx-auto"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
                Edit Name
              </button>
            </div>
          ) : (
            <div className="mt-4 w-full max-w-xs">
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full px-4 py-2 rounded-xl border-2 border-primary bg-white dark:bg-surface-dark text-center font-bold text-zinc-900 dark:text-white focus:outline-none"
                autoFocus
                placeholder="Enter username"
              />
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setEditMode(false)}
                  className="flex-1 py-2 bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-white font-bold rounded-xl hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveName}
                  className="flex-1 py-2 bg-primary text-zinc-900 font-bold rounded-xl hover:bg-primary/90 transition-colors"
                >
                  Save
                </button>
              </div>
            </div>
          )}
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
          <div className="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-2xl border-2 border-purple-200 dark:border-purple-700/30 flex flex-col items-center justify-center">
            <span className="material-symbols-outlined text-[32px] text-purple-500">star</span>
            <p className="text-xs font-semibold text-purple-700 dark:text-purple-400 uppercase mt-2">Stars</p>
            <p className="text-2xl font-extrabold text-purple-600 dark:text-purple-300">{stats.stars}</p>
          </div>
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
            {achievements.slice(0, 12).map((achievement, idx) => (
              <div
                key={achievement.id}
                className={`relative aspect-square flex flex-col items-center justify-center p-2 rounded-xl border-2 transition-all cursor-pointer group ${
                  achievement.unlocked
                    ? 'bg-primary/10 border-primary/30 dark:border-primary/20'
                    : 'bg-white dark:bg-surface-dark border-zinc-200 dark:border-white/10 opacity-40'
                }`}
                title={`${achievement.title}\n${achievement.description}\n${achievement.unlocked ? '✓ Unlocked' : `Progress: ${achievement.progress.percentage.toFixed(0)}%`}`}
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
          {achievements.length > 12 && (
            <button className="w-full mt-3 py-2 text-sm font-semibold text-primary hover:text-primary/80 transition-colors">
              View All ({achievements.length})
            </button>
          )}
        </div>

        {/* Referral System */}
        <div className="mb-6">
          <h3 className="text-lg font-bold text-zinc-900 dark:text-white mb-3">Referral</h3>
          <div className="p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 uppercase font-semibold">Your Code</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex-1 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-bold">
                {referralInfo?.referralCode || 'Loading...'}
              </div>
              <button
                onClick={handleCopyReferralCode}
                className="px-3 py-2 rounded-xl bg-primary text-zinc-900 font-bold"
              >
                Copy
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-white/10">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Referrals</p>
                <p className="text-lg font-bold text-zinc-900 dark:text-white">{referralInfo?.totalReferrals ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-white/10">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Rewards</p>
                <p className="text-lg font-bold text-amber-600 dark:text-amber-400">{referralInfo?.totalRewards ?? 0}</p>
              </div>
            </div>
            <div className="mt-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">Apply a friend's code</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={referralCodeInput}
                  onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/5 text-zinc-900 dark:text-white font-semibold"
                  placeholder="Enter code"
                />
                <button
                  onClick={handleApplyReferral}
                  disabled={applyingReferral || referralInfo?.referredBy}
                  className="px-4 py-2 rounded-xl bg-primary text-zinc-900 font-bold disabled:opacity-50"
                >
                  {referralInfo?.referredBy ? 'Applied' : (applyingReferral ? 'Applying...' : 'Apply')}
                </button>
              </div>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                You get {config?.rewards?.referralReferredCoins ?? 20} coins. Your friend gets {config?.rewards?.referralReferrerCoins ?? 50} coins.
              </p>
            </div>
          </div>
        </div>

        {/* Settings Section */}
        <div className="space-y-2 mt-8">
          <button className="w-full flex items-center gap-3 p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10 hover:border-primary/30 transition-colors">
            <span className="material-symbols-outlined text-zinc-600 dark:text-zinc-400">settings</span>
            <span className="font-semibold text-zinc-900 dark:text-white">Settings</span>
            <span className="material-symbols-outlined text-zinc-400 ml-auto">chevron_right</span>
          </button>
          <button className="w-full flex items-center gap-3 p-4 bg-white dark:bg-surface-dark rounded-2xl border border-zinc-200 dark:border-white/10 hover:border-primary/30 transition-colors">
            <span className="material-symbols-outlined text-zinc-600 dark:text-zinc-400">help</span>
            <span className="font-semibold text-zinc-900 dark:text-white">Help & Support</span>
            <span className="material-symbols-outlined text-zinc-400 ml-auto">chevron_right</span>
          </button>
          <button
            onClick={onLogoutClick}
            className="w-full flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/20 rounded-2xl border border-red-200 dark:border-red-700/30 hover:border-red-400 transition-colors"
          >
            <span className="material-symbols-outlined text-red-600 dark:text-red-400">logout</span>
            <span className="font-semibold text-red-600 dark:text-red-400">Logout</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default ProfileScreen
