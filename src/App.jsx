import React, { useState, useEffect, useRef } from 'react'
import GameScreen from './components/screens/GameScreen'
import HomeScreen from './components/screens/HomeScreen'
import LevelSelectScreen from './components/screens/LevelSelectScreen'
import WinScreen from './components/screens/WinScreen'
import FailScreen from './components/screens/FailScreen'
import LeaderboardScreen from './components/screens/LeaderboardScreen'
import ProfileScreen from './components/screens/ProfileScreen'
import DailyPuzzleScreen from './components/screens/DailyPuzzleScreen'
import TelegramLoginScreen from './components/screens/TelegramLoginScreen'
import TasksScreen from './components/screens/TasksScreen'
import AdminPayoutsScreen from './components/screens/AdminPayoutsScreen'
import AdminDashboardScreen from './components/screens/AdminDashboardScreen'
import HelpScreen from './components/screens/HelpScreen'
import StoreScreen from './components/screens/StoreScreen'
import OnboardingTour from './components/OnboardingTour'
import BottomNav from './components/BottomNav'
import { generatePuzzle } from './utils/gameLogic'
import {
  clearAuthSession,
  getAuthToken,
  getCachedUserData,
  getScopedStorageKey,
  persistAuthSession,
  resetClientSessionForTelegramAccount,
  saveUserData,
  updateCachedUserStats,
  queueOfflineGameCompletion,
  getOfflineGameCompletions,
  removeOfflineGameCompletion,
  updateLocalGameStats,
  incrementPendingDailyCoins,
  decrementPendingDailyCoins
} from './utils/persistence'
import { configAPI, gameAPI, userAPI } from './services/api'
import { getIntervalAdSettings, showInterstitialAd, startIntervalAds } from './services/ads'
import { initAnalytics, setAnalyticsUser, trackEvent, trackScreen } from './services/analytics'
import {
  getTelegramUserId,
  isInTelegramContext,
  getTelegramStartParam,
  onTelegramBackButtonClick,
  setTelegramBackButtonVisible
} from './services/telegram'

const App = () => {
  const defaultConfig = {
    rewards: {
      puzzleWinCoins: 50,
      gameWinCoins: 12,
      adTaskRewardCoins: 10,
      referralReferredTonMin: 0.01,
      referralReferredTonMax: 0.04,
      referralReferrerTonFirst: 0.01,
      referralReferrerTonSecond: 0.02,
      referralReferrerTonThird: 0.05,
      referralReferrerTonFourthPlusMin: 0.01,
      referralReferrerTonFourthPlusMax: 0.03
    },
    limits: {
      puzzleRetryLimit: 3,
      adTaskDailyLimit: 5
    },
    timers: {
      gameTimeLimitSeconds: 60,
      retryWaitSeconds: 30
    },
    costs: {
      retrySkipCoinCost: 10
    }
  }
  const [profileRefreshTick, setProfileRefreshTick] = useState(0)
  const [leaderboardRefreshTick, setLeaderboardRefreshTick] = useState(0)

  const baseRetryWaitSeconds = 30
  const retryWaitStepSeconds = 15
  const retryWaitResetMs = 10 * 60 * 1000
  const retryStateResetMs = 24 * 60 * 60 * 1000
  const retryStateKeyBase = 'retryCooldownByLevel'

  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [currentTab, setCurrentTab] = useState('home')
  const [currentScreen, setCurrentScreen] = useState('home')
  const [puzzleCache, setPuzzleCache] = useState({})
  const [gameConfig, setGameConfig] = useState(defaultConfig)
  const [gameRetryCount, setGameRetryCount] = useState(0)
  const [retryWaitSeconds, setRetryWaitSeconds] = useState(baseRetryWaitSeconds)
  const [activeRetryLevel, setActiveRetryLevel] = useState(null)
  const [retryCooldownByLevel, setRetryCooldownByLevel] = useState({})
  const [syncTick, setSyncTick] = useState(0)
  const retryCooldownRef = useRef({})
  const analyticsReadyRef = useRef(false)
  const syncInProgressRef = useRef(false)
  const backfillCheckedRef = useRef(false)
  const referralApplyRef = useRef(false)
  const intervalAdStateRef = useRef({ currentScreen: 'home', currentTab: 'home' })
  const [gameState, setGameState] = useState({
    grid: [],
    target: 0,
    puzzleId: null,
    puzzleMode: 'normal',
    puzzleSource: 'local',
    puzzleStartedAt: null,
    lastMove: null,
    hintUsed: false,
    solutionAdViewed: false,
    coins: 150,
    tickets: 0,
    stars: 0,
    moveCount: 0,
    selectedRow: null,
    selectedCol: null,
    selectedType: null,
    undoAvailable: false,
    currentLevel: 1,
    completedLevels: [],
    coinsWon: 0,
  })
  const [showOnboarding, setShowOnboarding] = useState(false)

  useEffect(() => {
    if (!analyticsReadyRef.current) {
      initAnalytics('G-CJVXG39BH6')
      analyticsReadyRef.current = true
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const startParamRaw = getTelegramStartParam()
    const startParam = startParamRaw?.startsWith('ref_')
      ? startParamRaw.slice(4)
      : startParamRaw

    const params = new URLSearchParams(window.location.search)
    const refCode = params.get('ref')
    const pendingCode = (startParam || refCode || '').trim()

    if (!pendingCode) return

    localStorage.setItem('pendingReferralCode', pendingCode.toUpperCase())

    if (refCode) {
      params.delete('ref')
      const nextQuery = params.toString()
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash || ''}`
      window.history.replaceState({}, '', nextUrl)
    }
  }, [])

  useEffect(() => {
    const applyAdminRoute = () => {
      const hash = window.location.hash
      if (hash === '#admin' || hash === '#admin-dashboard') {
        setCurrentScreen('adminDashboard')
        setCurrentTab('home')
      }
      if (hash === '#admin-payouts') {
        setCurrentScreen('adminPayouts')
        setCurrentTab('home')
      }
    }

    applyAdminRoute()
    window.addEventListener('hashchange', applyAdminRoute)
    return () => window.removeEventListener('hashchange', applyAdminRoute)
  }, [])

  useEffect(() => {
    const screenName = currentScreen === 'home'
      ? `home_${currentTab}`
      : currentScreen
    trackScreen(screenName, { screen_class: 'App' })
  }, [currentScreen, currentTab])

  useEffect(() => {
    intervalAdStateRef.current = { currentScreen, currentTab }
  }, [currentScreen, currentTab])

  useEffect(() => {
    if (loading || !isAuthenticated || showOnboarding) return
    if ((user?.currentLevel || 1) <= 3) return

    const settings = getIntervalAdSettings()
    if (!settings.enabled) return

    return startIntervalAds({
      intervalMs: settings.intervalMs,
      initialDelayMs: settings.initialDelayMs,
      requestVar: () => {
        const { currentScreen: screen, currentTab: tab } = intervalAdStateRef.current
        return `interval_${screen}_${tab}`
      },
      shouldShow: () => {
        const { currentScreen: screen } = intervalAdStateRef.current
        return screen !== 'game' && screen !== 'dailyPuzzle' && screen !== 'adminPayouts' && screen !== 'adminDashboard'
      },
      onShown: () => {
        const { currentScreen: screen, currentTab: tab } = intervalAdStateRef.current
        trackEvent('interval_ad_shown', { screen, tab })
      },
      onError: (error) => {
        console.error('Interval ad failed to show:', error)
        const { currentScreen: screen, currentTab: tab } = intervalAdStateRef.current
        trackEvent('interval_ad_failed', {
          screen,
          tab,
          message: error?.message || 'unknown_error'
        })
      }
    })
  }, [loading, isAuthenticated, showOnboarding, user?.currentLevel])

  useEffect(() => {
    const retryStateKey = getScopedStorageKey(retryStateKeyBase)

    try {
      const raw = localStorage.getItem(retryStateKey)
      if (!raw) {
        retryCooldownRef.current = {}
        setRetryCooldownByLevel({})
        return
      }
      const stored = JSON.parse(raw)
      const now = Date.now()
      const nextMap = Object.entries(stored || {}).reduce((acc, [levelKey, entry]) => {
        const lastAt = Number(entry?.lastRetryEventAt || 0)
        const waitSeconds = Number(entry?.retryWaitSeconds || 0)
        if (!lastAt || !waitSeconds) return acc

        const ageMs = now - lastAt
        if (ageMs >= retryStateResetMs) return acc

        acc[levelKey] = {
          lastRetryEventAt: lastAt,
          retryWaitSeconds: Math.max(baseRetryWaitSeconds, waitSeconds)
        }
        return acc
      }, {})

      retryCooldownRef.current = nextMap
      setRetryCooldownByLevel(nextMap)
    } catch (error) {
      console.error('Failed to restore retry cooldown state:', error)
      retryCooldownRef.current = {}
      setRetryCooldownByLevel({})
    }
  }, [retryStateKeyBase, user?.telegramId, isAuthenticated])

  useEffect(() => {
    retryCooldownRef.current = retryCooldownByLevel
  }, [retryCooldownByLevel])

  // Initialize app and check for existing session
  useEffect(() => {
    let cancelled = false

    const applyProfileState = (profile) => {
      if (!profile || cancelled) return

      saveUserData(profile)
      setUser(profile)
      setGameState(prev => ({
        ...prev,
        coins: profile.coins ?? prev.coins,
        tickets: profile.tickets ?? prev.tickets,
        stars: profile.stars ?? prev.stars,
        currentLevel: profile.currentLevel ?? prev.currentLevel,
        completedLevels: profile.completedLevels ?? prev.completedLevels
      }))
      if (profile.telegramId) {
        setAnalyticsUser(String(profile.telegramId), {
          telegramUsername: profile.telegramUsername || undefined
        })
      }
      setIsAuthenticated(true)
    }

    const initializeApp = async () => {
      const telegramContext = isInTelegramContext()
      const currentTelegramId = telegramContext ? String(getTelegramUserId() || '') : null
      const resetForAccountSwitch = telegramContext
        ? resetClientSessionForTelegramAccount(currentTelegramId)
        : false
      const token = telegramContext ? null : getAuthToken()
      const cachedUser = token ? getCachedUserData() : null

      try {
        if (resetForAccountSwitch) {
          retryCooldownRef.current = {}
          setRetryCooldownByLevel({})
        }

        if (token && cachedUser) {
          if (!cachedUser.onboardingCompleted) {
            setShowOnboarding(true)
          }

          setUser(cachedUser)
          setGameState(prev => ({
            ...prev,
            coins: cachedUser.coins,
            tickets: cachedUser.tickets || 0,
            stars: cachedUser.stars || 0,
            currentLevel: cachedUser.currentLevel,
            completedLevels: cachedUser.completedLevels || []
          }))
          if (cachedUser.telegramId) {
            setAnalyticsUser(String(cachedUser.telegramId), {
              telegramUsername: cachedUser.telegramUsername || undefined
            })
          }
          setIsAuthenticated(true)
          setLoading(false)
        }

        if (!token) {
          setLoading(false)
        }

        const configPromise = configAPI.getGameplay()
          .then((configResponse) => {
            if (!cancelled && configResponse?.data) {
              setGameConfig(configResponse.data)
            }
          })
          .catch((error) => {
            console.warn('Config refresh failed:', error)
          })

        if (token) {
          const profilePromise = userAPI.getProfile()
            .then((profileResponse) => {
              applyProfileState(profileResponse?.data)
            })
            .catch((error) => {
              console.warn('Profile refresh failed:', error)
            })

          if (!cachedUser) {
            await Promise.allSettled([configPromise, profilePromise])
            if (!cancelled) setLoading(false)
          }
        } else if (telegramContext && !cancelled) {
          setLoading(false)
        }
      } catch (error) {
        console.error('Error initializing app:', error)
        if (!cancelled) setLoading(false)
      }
    }

    initializeApp()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const handleOnline = () => {
      setSyncTick(prev => prev + 1)
    }

    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [])

  useEffect(() => {
    const syncOfflineCompletions = async () => {
      if (!isAuthenticated || syncInProgressRef.current) return
      const queue = getOfflineGameCompletions()
      if (!queue.length) return

      syncInProgressRef.current = true
      try {
        for (const entry of queue) {
          try {
            const payload = entry.payload || {}
            if (!payload.puzzleId || !payload.move) {
              removeOfflineGameCompletion(entry.id)
              continue
            }

            const response = await gameAPI.submitMove(
              payload.puzzleId,
              payload.mode || 'normal',
              payload.move,
              payload.timeToSolve,
              {
                hintUsed: payload.hintUsed,
                solutionAdViewed: payload.solutionAdViewed
              }
            )

            const data = response?.data
            if (data?.success) {
              if (data.newCoins !== undefined || data.currentLevel !== undefined || data.completedLevels) {
                setGameState(prev => ({
                  ...prev,
                  coins: data.newCoins ?? prev.coins,
                  currentLevel: data.currentLevel ?? prev.currentLevel,
                  completedLevels: data.completedLevels ?? prev.completedLevels
                }))

                setUser(prev => (prev ? {
                  ...prev,
                  coins: data.newCoins ?? prev.coins,
                  tonBalance: data.newTonBalance ?? prev.tonBalance,
                  currentLevel: data.currentLevel ?? prev.currentLevel,
                  completedLevels: data.completedLevels ?? prev.completedLevels
                } : prev))

                if (user) {
                  updateCachedUserStats({
                    coins: data.newCoins ?? user.coins,
                    tonBalance: data.newTonBalance ?? user.tonBalance,
                    currentLevel: data.currentLevel ?? user.currentLevel,
                    completedLevels: data.completedLevels ?? user.completedLevels
                  })
                }
              }

              const entryDateKey = new Date(entry.createdAt || Date.now()).toISOString().slice(0, 10)
              decrementPendingDailyCoins(entryDateKey, 1)
              removeOfflineGameCompletion(entry.id)
            } else {
              break
            }
          } catch (error) {
            console.warn('Offline completion sync failed:', error)
            break
          }
        }
      } finally {
        syncInProgressRef.current = false
      }
    }

    const backfillMissingCompletions = async () => {
      if (!isAuthenticated || backfillCheckedRef.current) return

      try {
        const cachedUser = getCachedUserData()
        if (!cachedUser?.completedLevels?.length) {
          backfillCheckedRef.current = true
          return
        }

        const profileResponse = await userAPI.getProfile()
        const serverCompleted = profileResponse?.data?.completedLevels || []
        const missingLevels = cachedUser.completedLevels.filter(
          (level) => !serverCompleted.includes(level)
        )

        if (!missingLevels.length) {
          backfillCheckedRef.current = true
          return
        }

        backfillCheckedRef.current = true
      } catch (error) {
        console.warn('Offline completion backfill failed:', error)
      }
    }

    const runSync = async () => {
      await backfillMissingCompletions()
      await syncOfflineCompletions()
    }

    runSync()
  }, [isAuthenticated, user, syncTick])

  useEffect(() => {
    const applyPendingReferral = async () => {
      if (!isAuthenticated || !user || referralApplyRef.current) return

      const pendingCode = localStorage.getItem('pendingReferralCode')
      if (!pendingCode) return

      if (user.referredBy) {
        localStorage.removeItem('pendingReferralCode')
        return
      }

      referralApplyRef.current = true

      try {
        const response = await userAPI.applyReferralCode(pendingCode)
        if (response?.data?.success) {
          localStorage.removeItem('pendingReferralCode')
          setProfileRefreshTick(prev => prev + 1)
          const profileResponse = await userAPI.getProfile()
          const profile = profileResponse?.data
          if (profile) {
            saveUserData(profile)
            setUser(profile)
            setGameState(prev => ({
              ...prev,
              coins: profile.coins ?? prev.coins,
              tickets: profile.tickets ?? prev.tickets,
              stars: profile.stars ?? prev.stars,
              currentLevel: profile.currentLevel ?? prev.currentLevel,
              completedLevels: profile.completedLevels ?? prev.completedLevels
            }))
          }
        }
      } catch (error) {
        const message = error?.response?.data?.message
        if (message && [
          'Referral already applied',
          'Cannot use your own referral code',
          'Referral code not found'
        ].includes(message)) {
          localStorage.removeItem('pendingReferralCode')
        }
        console.warn('Auto-apply referral failed:', error)
      } finally {
        referralApplyRef.current = false
      }
    }

    applyPendingReferral()
  }, [isAuthenticated, user])

  const handleLoginSuccess = (userData) => {
    const shouldForcePreview = typeof window !== 'undefined' && sessionStorage.getItem('devForceOnboardingPreview') === '1'

    persistAuthSession(getAuthToken(), userData)
    setUser(userData)
    setIsAuthenticated(true)
    if (userData?.telegramId) {
      setAnalyticsUser(String(userData.telegramId), {
        telegramUsername: userData.telegramUsername || undefined
      })
    }
    
    // Initialize game state with user data
    setGameState(prev => ({
      ...prev,
      coins: userData.coins,
      tickets: userData.tickets || 0,
      stars: userData.stars || 0,
      currentLevel: userData.currentLevel,
      completedLevels: userData.completedLevels || []
    }))

    if (shouldForcePreview || !userData?.onboardingCompleted) {
      setShowOnboarding(true)
    }

    if (shouldForcePreview && typeof window !== 'undefined') {
      sessionStorage.removeItem('devForceOnboardingPreview')
    }
  }

  const handleLogout = () => {
    clearAuthSession()
    setUser(null)
    setIsAuthenticated(false)
    setCurrentScreen('home')
    setCurrentTab('home')
    retryCooldownRef.current = {}
    setRetryCooldownByLevel({})
  }

  const showLevelSelect = () => {
    setCurrentScreen('levelSelect')
    setCurrentTab('home')
    trackEvent('navigate_level_select')
  }

  const showDailyPuzzle = () => {
    setCurrentScreen('dailyPuzzle')
    setCurrentTab('home')
    trackEvent('navigate_daily_puzzle')
  }

  const handleDailyPuzzleWin = (coinsWon) => {
    setGameState(prev => ({
      ...prev,
      coins: prev.coins + coinsWon,
      coinsWon: coinsWon,
    }))
    setCurrentScreen('win')
    trackEvent('daily_puzzle_win', { coinsWon })
    // Update cached stats
    if (user) {
      updateCachedUserStats({ coins: gameState.coins + coinsWon })
    }
  }

  const handleDailyPuzzleLose = () => {
    setCurrentScreen('fail')
    trackEvent('daily_puzzle_lose')
  }

  const getRemainingRetrySeconds = (level) => {
    const entry = retryCooldownRef.current?.[level]
    if (!entry) return 0
    const expiresAt = entry.lastRetryEventAt + entry.retryWaitSeconds * 1000
    const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
    return remaining
  }

  const updateRetryWaitSeconds = (level) => {
    const now = Date.now()
    const entry = retryCooldownRef.current?.[level]
    const elapsed = entry ? now - entry.lastRetryEventAt : Number.POSITIVE_INFINITY
    const nextSeconds = (!entry || elapsed >= retryWaitResetMs)
      ? baseRetryWaitSeconds
      : entry.retryWaitSeconds + retryWaitStepSeconds

    const nextMap = {
      ...retryCooldownRef.current,
      [level]: {
        lastRetryEventAt: now,
        retryWaitSeconds: Math.max(baseRetryWaitSeconds, nextSeconds)
      }
    }

    setRetryCooldownByLevel(nextMap)
    setRetryWaitSeconds(Math.max(baseRetryWaitSeconds, nextSeconds))
    setActiveRetryLevel(level)

    try {
      localStorage.setItem(getScopedStorageKey(retryStateKeyBase), JSON.stringify(nextMap))
    } catch (error) {
      console.error('Failed to persist retry cooldown state:', error)
    }
  }

  const clearRetryCooldownForLevel = (level) => {
    if (!level) return
    if (!retryCooldownRef.current?.[level]) return

    const nextMap = { ...retryCooldownRef.current }
    delete nextMap[level]

    setRetryCooldownByLevel(nextMap)
    if (activeRetryLevel === level) {
      setActiveRetryLevel(null)
      setRetryWaitSeconds(baseRetryWaitSeconds)
    }

    try {
      localStorage.setItem(getScopedStorageKey(retryStateKeyBase), JSON.stringify(nextMap))
    } catch (error) {
      console.error('Failed to persist retry cooldown state:', error)
    }
  }

  const handleCoinsChange = (newCoins) => {
    setGameState(prev => ({
      ...prev,
      coins: newCoins
    }))
    // Update cached stats
    if (user) {
      updateCachedUserStats({ coins: newCoins })
    }
  }

  const startGame = async (level, { isRetry = false, clearCooldown = false } = {}) => {
    if (!isRetry) {
      const remaining = getRemainingRetrySeconds(level)
      if (remaining > 0) {
        setRetryWaitSeconds(remaining)
        setActiveRetryLevel(level)
        setGameState(prev => ({
          ...prev,
          currentLevel: level
        }))
        setCurrentScreen('fail')
        setCurrentTab('home')
        trackEvent('retry_cooldown_gate', { level, remainingSeconds: remaining })
        return
      }
    }

    let puzzle
    let puzzleId = null
    let puzzleMode = 'normal'
    let puzzleSource = 'server'

    try {
      const response = await gameAPI.getPuzzle('normal', level)
      const data = response.data
      puzzle = { grid: data.grid, target: data.target }
      puzzleId = data.puzzleId
      puzzleMode = data.mode || 'normal'
    } catch (error) {
      console.warn('Falling back to local puzzle generation:', error)
      puzzleSource = 'local'
      if (puzzleCache[level]) {
        puzzle = puzzleCache[level]
      } else {
        puzzle = generatePuzzle(level)
        setPuzzleCache(prev => ({
          ...prev,
          [level]: puzzle
        }))
      }
    }

    setGameState(prev => ({
      ...prev,
      grid: puzzle.grid.map(row => [...row]),
      target: puzzle.target,
      puzzleId,
      puzzleMode,
      puzzleSource,
      puzzleStartedAt: Date.now(),
      lastMove: null,
      hintUsed: false,
      freeHintUsed: false,
      solutionAdViewed: false,
      currentLevel: level,
      moveCount: 0,
      selectedRow: null,
      selectedCol: null,
      selectedType: null,
      undoAvailable: false,
    }))
    if (!isRetry) {
      setGameRetryCount(0)
    }
    setActiveRetryLevel(null)
    if (clearCooldown) {
      clearRetryCooldownForLevel(level)
    }
    setCurrentScreen('game')
    setCurrentTab('home')
    trackEvent('level_start', { level, isRetry, source: puzzleSource })
  }

  const submitMoveToBackend = async (moveOverride) => {
    const moveToSubmit = moveOverride || gameState.lastMove

    if (!gameState.puzzleId || !moveToSubmit) {
      console.warn('Submit move skipped: missing puzzleId or lastMove', {
        puzzleId: gameState.puzzleId,
        lastMove: moveToSubmit,
        puzzleSource: gameState.puzzleSource,
        puzzleMode: gameState.puzzleMode
      })
      return null
    }

    const timeToSolve = gameState.puzzleStartedAt
      ? Date.now() - gameState.puzzleStartedAt
      : undefined

    try {
      const response = await gameAPI.submitMove(
        gameState.puzzleId,
        gameState.puzzleMode || 'normal',
        moveToSubmit,
        timeToSolve,
        {
          hintUsed: gameState.hintUsed,
          solutionAdViewed: gameState.solutionAdViewed
        }
      )
      return response.data
    } catch (error) {
      console.error('Error submitting move:', error)
      return null
    }
  }

  const handleWin = async (moveOverride) => {
    const hintPenalty = gameState.hintUsed && !gameState.solutionAdViewed ? 5 : 0
    const coinsWon = Math.max(0, gameConfig.rewards.gameWinCoins - hintPenalty)
    const level = gameState.currentLevel

    const serverResult = await submitMoveToBackend(moveOverride)
    if (serverResult) {
      const resolvedWin = Boolean(serverResult.won)
      const newCoins = serverResult.newCoins ?? gameState.coins
      const newTonBalance = serverResult.newTonBalance ?? user?.tonBalance
      const newCompletedLevels = serverResult.completedLevels ?? gameState.completedLevels
      const nextLevel = serverResult.currentLevel ?? (resolvedWin ? level + 1 : level)
      const earnedCoins = serverResult.coinsEarned ?? (resolvedWin ? coinsWon : 0)

      setGameState(prev => ({
        ...prev,
        coins: newCoins,
        completedLevels: newCompletedLevels,
        currentLevel: nextLevel,
        coinsWon: earnedCoins
      }))

      setUser(prev => (prev ? {
        ...prev,
        coins: newCoins,
        tonBalance: newTonBalance ?? prev.tonBalance,
        currentLevel: nextLevel,
        completedLevels: newCompletedLevels
      } : prev))

      if (user) {
        updateCachedUserStats({
          coins: newCoins,
          tonBalance: newTonBalance ?? user.tonBalance,
          currentLevel: nextLevel,
          completedLevels: newCompletedLevels
        })
      }

      if (resolvedWin) {
        setGameRetryCount(0)
        clearRetryCooldownForLevel(level)
        setCurrentScreen('win')
        trackEvent('level_win', { level, coinsWon: earnedCoins })
        setProfileRefreshTick(prev => prev + 1)
        setLeaderboardRefreshTick(prev => prev + 1)
        updateLocalGameStats({ gamesDelta: 1, winsDelta: 1 })
      } else {
        updateRetryWaitSeconds(level)
        setCurrentScreen('fail')
        trackEvent('level_lose', { level })
        updateLocalGameStats({ gamesDelta: 1, winsDelta: 0 })
      }

      return
    }

    // Queue secure move submission for later sync
    const timeToSolve = gameState.puzzleStartedAt
      ? Date.now() - gameState.puzzleStartedAt
      : undefined

    console.warn('Submit move failed, queueing offline completion')
    queueOfflineGameCompletion({
      puzzleId: gameState.puzzleId,
      mode: gameState.puzzleMode || 'normal',
      move: moveOverride || gameState.lastMove,
      timeToSolve,
      hintUsed: gameState.hintUsed,
      solutionAdViewed: gameState.solutionAdViewed
    })
    incrementPendingDailyCoins()
    // Fallback to local update if backend fails
    const newCompletedLevels = gameState.completedLevels.includes(level)
      ? gameState.completedLevels
      : [...gameState.completedLevels, level]
    const nextLevel = level + 1
    const newCoins = gameState.coins + coinsWon

    setGameState(prev => ({
      ...prev,
      coins: newCoins,
      completedLevels: newCompletedLevels,
      currentLevel: nextLevel,
      coinsWon: coinsWon,
    }))
    setGameRetryCount(0)

    setUser(prev => (prev ? {
      ...prev,
      coins: newCoins,
      currentLevel: nextLevel,
      completedLevels: newCompletedLevels
    } : prev))

    if (user) {
      updateCachedUserStats({
        coins: newCoins,
        currentLevel: nextLevel,
        completedLevels: newCompletedLevels
      })
    }

    clearRetryCooldownForLevel(level)

    setCurrentScreen('win')
    trackEvent('level_win', { level, coinsWon })
    setProfileRefreshTick(prev => prev + 1)
    setLeaderboardRefreshTick(prev => prev + 1)
    updateLocalGameStats({ gamesDelta: 1, winsDelta: 1 })
  }

  const handleLose = async (moveOverride) => {
    const level = gameState.currentLevel

    const serverResult = await submitMoveToBackend(moveOverride)
    if (serverResult) {
      const resolvedWin = Boolean(serverResult.won)
      const newCoins = serverResult.newCoins ?? gameState.coins
      const newTonBalance = serverResult.newTonBalance ?? user?.tonBalance
      const newCompletedLevels = serverResult.completedLevels ?? gameState.completedLevels
      const nextLevel = serverResult.currentLevel ?? level
      const earnedCoins = serverResult.coinsEarned ?? 0

      setGameState(prev => ({
        ...prev,
        coins: newCoins,
        completedLevels: newCompletedLevels,
        currentLevel: nextLevel,
        coinsWon: earnedCoins
      }))

      setUser(prev => (prev ? {
        ...prev,
        coins: newCoins,
        tonBalance: newTonBalance ?? prev.tonBalance,
        currentLevel: nextLevel,
        completedLevels: newCompletedLevels
      } : prev))

      if (user) {
        updateCachedUserStats({
          coins: newCoins,
          tonBalance: newTonBalance ?? user.tonBalance,
          currentLevel: nextLevel,
          completedLevels: newCompletedLevels
        })
      }

      if (resolvedWin) {
        setGameRetryCount(0)
        clearRetryCooldownForLevel(level)
        setCurrentScreen('win')
        trackEvent('level_win', { level, coinsWon: earnedCoins })
        setProfileRefreshTick(prev => prev + 1)
        setLeaderboardRefreshTick(prev => prev + 1)
        updateLocalGameStats({ gamesDelta: 1, winsDelta: 1 })
      } else {
        updateRetryWaitSeconds(level)
        setCurrentScreen('fail')
        trackEvent('level_lose', { level })
        updateLocalGameStats({ gamesDelta: 1, winsDelta: 0 })
      }

      return
    }

    updateRetryWaitSeconds(level)
    setCurrentScreen('fail')
    trackEvent('level_lose', { level })
    updateLocalGameStats({ gamesDelta: 1, winsDelta: 0 })
  }

  const handleTimeout = () => {
    updateRetryWaitSeconds(gameState.currentLevel)
    trackEvent('level_timeout', { level: gameState.currentLevel })
  }

  const handleNextPuzzle = () => {
    trackEvent('next_puzzle', { level: gameState.currentLevel })
    startGame(gameState.currentLevel)
  }

  const handleRetry = ({ clearCooldown = false, source = 'free' } = {}) => {
    const level = activeRetryLevel ?? gameState.currentLevel
    setGameRetryCount(1)
    startGame(level, { isRetry: true, clearCooldown })
    if (source === 'free') {
      trackEvent('retry_free', { level })
    }
  }

  const handleSkipWaitWithCoins = async () => {
    const cost = gameConfig.costs.retrySkipCoinCost
    if (gameState.coins < cost) {
      alert('Not enough coins to skip the wait')
      return false
    }

    try {
      const response = await userAPI.skipRetryWithCoins()
      if (response.data?.coins !== undefined) {
        handleCoinsChange(response.data.coins)
      } else {
        handleCoinsChange(gameState.coins - cost)
      }
      trackEvent('retry_coin', {
        level: activeRetryLevel ?? gameState.currentLevel,
        cost
      })
      handleRetry({ clearCooldown: true, source: 'coin' })
      return true
    } catch (error) {
      console.error('Failed to spend coins:', error)
      alert('Failed to spend coins. Please try again.')
      return false
    }
  }

  const handleSkipWaitWithAd = async () => {
    try {
      await showInterstitialAd()
      trackEvent('retry_ad', {
        level: activeRetryLevel ?? gameState.currentLevel
      })
      handleRetry({ clearCooldown: true, source: 'ad' })
    } catch (error) {
      console.error('Ad failed to show:', error)
      alert('Ad failed to load. Please try again.')
    }
  }

  const handleGoHome = () => {
    setCurrentScreen('home')
    setCurrentTab('home')
  }

  const handleGoBackToLevelSelect = () => {
    setCurrentScreen('levelSelect')
  }

  const handleOpenHelp = () => {
    setCurrentScreen('help')
    setCurrentTab('profile')
  }

  const handleCloseHelp = () => {
    setCurrentScreen('home')
    setCurrentTab('profile')
  }

  const handleOpenStore = () => {
    setCurrentScreen('store')
    setCurrentTab('home')
  }

  const handleStoreBalancesUpdate = (balances) => {
    if (!balances) return
    const nextCoins = balances.coins ?? gameState.coins
    const nextTickets = balances.tickets ?? gameState.tickets
    const nextStars = balances.stars ?? gameState.stars

    setGameState(prev => ({
      ...prev,
      coins: nextCoins,
      tickets: nextTickets,
      stars: nextStars
    }))

    setUser(prev => (prev ? {
      ...prev,
      coins: nextCoins,
      tickets: nextTickets,
      stars: nextStars,
      tonBalance: balances.tonBalance ?? prev.tonBalance,
      activeBoost: balances.activeBoost ?? prev.activeBoost
    } : prev))

    updateCachedUserStats({
      coins: nextCoins,
      tickets: nextTickets,
      stars: nextStars,
      tonBalance: balances.tonBalance,
      activeBoost: balances.activeBoost
    })
    setProfileRefreshTick(prev => prev + 1)
  }

  const handleTabChange = (tab) => {
    if (tab === 'tasks') {
      setCurrentScreen('tasks')
      setCurrentTab('tasks')
    } else {
      setCurrentTab(tab)
      setCurrentScreen('home')
    }
  }

  const showTasks = () => {
    setCurrentScreen('tasks')
    setCurrentTab('home')
  }

  useEffect(() => {
    if (loading || !isAuthenticated || showOnboarding) {
      setTelegramBackButtonVisible(false)
      return
    }

    let backAction = null

    if (currentScreen === 'home') {
      if (currentTab === 'leaderboard' || currentTab === 'profile') {
        backAction = () => {
          setCurrentScreen('home')
          setCurrentTab('home')
        }
      }
    } else if (currentScreen === 'tasks') {
      backAction = () => {
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'levelSelect') {
      backAction = () => {
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'game') {
      backAction = () => {
        setCurrentScreen('levelSelect')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'win' || currentScreen === 'fail') {
      backAction = () => {
        setCurrentScreen('levelSelect')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'dailyPuzzle') {
      backAction = () => {
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'adminPayouts') {
      backAction = () => {
        window.location.hash = ''
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'adminDashboard') {
      backAction = () => {
        window.location.hash = ''
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    } else if (currentScreen === 'help') {
      backAction = () => {
        setCurrentScreen('home')
        setCurrentTab('profile')
      }
    } else if (currentScreen === 'store') {
      backAction = () => {
        setCurrentScreen('home')
        setCurrentTab('home')
      }
    }

    if (!backAction) {
      setTelegramBackButtonVisible(false)
      return
    }

    setTelegramBackButtonVisible(true)
    const unsubscribe = onTelegramBackButtonClick(() => {
      trackEvent('telegram_back_button', {
        screen: currentScreen,
        tab: currentTab
      })
      backAction()
    })

    return () => {
      unsubscribe()
      setTelegramBackButtonVisible(false)
    }
  }, [loading, isAuthenticated, showOnboarding, currentScreen, currentTab])

  // Show loading screen
  if (loading) {
    return (
      <div className="w-full h-[100vh] bg-gradient-to-b from-[#0d1b14] to-[#0a0f0c] flex items-center justify-center">
        <div className="text-center text-white">
          <div className="animate-spin mb-4">
            <span className="material-symbols-outlined text-5xl">sports_esports</span>
          </div>
          <p className="text-lg font-semibold">Loading...</p>
        </div>
      </div>
    )
  }

  // Show login screen if not authenticated
  if (!isAuthenticated) {
    return (
      <TelegramLoginScreen 
        onLoginSuccess={handleLoginSuccess}
        onLoginError={(error) => console.error('Login error:', error)}
      />
    )
  }

  // Main app
  return (
    <div className="w-full h-[100vh] overflow-hidden bg-background-light dark:bg-background-dark">
      <div className="w-full h-full overflow-hidden">
        {currentScreen === 'tasks' && (
          <TasksScreen
            onBack={handleGoHome}
            coins={gameState.coins}
            onCoinsChange={(newCoins) => handleCoinsChange(newCoins)}
            user={user}
            config={gameConfig}
          />
        )}
        {currentScreen === 'dailyPuzzle' && (
          <DailyPuzzleScreen
            onBack={handleGoHome}
            onWin={handleDailyPuzzleWin}
            onLose={handleDailyPuzzleLose}
            coins={gameState.coins}
            onCoinsChange={handleCoinsChange}
            config={gameConfig}
          />
        )}
        {currentScreen === 'levelSelect' && (
          <LevelSelectScreen
            completedLevels={gameState.completedLevels}
            currentLevel={gameState.currentLevel}
            onLevelSelect={startGame}
            onGoBack={handleGoHome}
          />
        )}
        {currentScreen === 'game' && (
          <GameScreen
            key={`${gameState.currentLevel}-${gameState.grid.length}`}
            gameState={gameState}
            setGameState={setGameState}
            onWin={handleWin}
            onLose={handleLose}
            onGoHome={handleGoBackToLevelSelect}
            onRetry={handleRetry}
            onTimeout={handleTimeout}
            onTimeoutRetryWithCoins={handleSkipWaitWithCoins}
            coins={gameState.coins}
            retryCoinCost={gameConfig.costs.retrySkipCoinCost}
            config={gameConfig}
          />
        )}
        {currentScreen === 'win' && (
          <WinScreen 
            onNextClick={handleNextPuzzle}
            onHomeClick={handleGoHome}
            level={gameState.currentLevel - 1}
            coinsWon={gameState.coinsWon}
          />
        )}
        {currentScreen === 'fail' && (
          <FailScreen
            coins={gameState.coins}
            onRetryClick={handleRetry}
            onGoHomeClick={handleGoBackToLevelSelect}
            retryWaitSeconds={retryWaitSeconds}
            retryCoinCost={gameConfig.costs.retrySkipCoinCost}
            canRetry
            onSkipWaitWithAd={handleSkipWaitWithAd}
            onSkipWaitWithCoins={handleSkipWaitWithCoins}
          />
        )}
        {currentScreen === 'adminPayouts' && (
          <AdminPayoutsScreen
            onBack={() => {
              window.location.hash = ''
              handleGoHome()
            }}
          />
        )}
        {currentScreen === 'adminDashboard' && (
          <AdminDashboardScreen
            onBack={() => {
              window.location.hash = ''
              handleGoHome()
            }}
          />
        )}
        {currentScreen === 'help' && (
          <HelpScreen onBack={handleCloseHelp} />
        )}
        {currentScreen === 'store' && (
          <StoreScreen
            onBack={handleGoHome}
            onBalancesUpdate={handleStoreBalancesUpdate}
          />
        )}
        {currentScreen === 'home' && currentTab === 'home' && (
          <HomeScreen 
            onPlayClick={showLevelSelect} 
            onDailyPuzzleClick={showDailyPuzzle}
            onStoreClick={handleOpenStore}
            user={user}
          />
        )}
        {currentScreen === 'home' && currentTab === 'leaderboard' && (
          <LeaderboardScreen user={user} refreshKey={leaderboardRefreshTick} />
        )}
        {currentScreen === 'home' && currentTab === 'profile' && (
          <ProfileScreen 
            coins={gameState.coins} 
            user={user}
            onHelpClick={handleOpenHelp}
            onAdminClick={() => {
              window.location.hash = 'admin'
              setCurrentScreen('adminDashboard')
              setCurrentTab('home')
            }}
            config={gameConfig}
            refreshKey={profileRefreshTick}
          />
        )}
      </div>

      {(currentScreen === 'home' || currentScreen === 'tasks') && (
        <BottomNav currentTab={currentTab} onTabChange={handleTabChange} />
      )}
      
      {/* Onboarding Tour */}
      {showOnboarding && (
        <OnboardingTour 
          onComplete={() => {
            setShowOnboarding(false)
            // Update user state
            const updatedUser = { ...user, onboardingCompleted: true }
            setUser(updatedUser)
            saveUserData(updatedUser)
          }}
        />
      )}
    </div>
  )
}

export default App


