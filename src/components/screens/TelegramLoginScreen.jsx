import React, { useState, useEffect } from 'react'
import { authAPI } from '../../services/api'
import { 
  getTelegramInitData, 
  isInTelegramContext, 
  getTelegramUserData,
  expandTelegramWebApp,
  initTelegramWebApp 
} from '../../services/telegram'

const TelegramLoginScreen = ({ onLoginSuccess, onLoginError }) => {
  const [loading, setLoading] = useState(false)
  const [devMode] = useState(import.meta.env.DEV)
  const [testUserId, setTestUserId] = useState(123456789)
  const [inTelegram] = useState(isInTelegramContext())
  const [error, setError] = useState(null)

  // Initialize Telegram Web App on mount
  useEffect(() => {
    const tg = initTelegramWebApp()
    if (tg) {
      console.log('Telegram Web App initialized')
      expandTelegramWebApp()
      // Auto-authenticate if in Telegram context
      if (isInTelegramContext()) {
        authenticateWithTelegram()
      }
    }
  }, [])

  // Authenticate with Telegram
  const authenticateWithTelegram = async () => {
    setLoading(true)
    setError(null)

    try {
      const initData = getTelegramInitData()
      
      if (!initData) {
        throw new Error('No Telegram init data available')
      }

      console.log('Authenticating with Telegram...')
      
      const response = await authAPI.telegramAuth(initData)
      
      if (response.data.success) {
        const { token, user } = response.data
        
        // Store token securely
        localStorage.setItem('token', token)
        
        // Store minimal user data in localStorage for quick access
        localStorage.setItem('user', JSON.stringify({
          _id: user._id,
          telegramId: user.telegramId,
          telegramUsername: user.telegramUsername,
          telegramFirstName: user.telegramFirstName,
          telegramPhotoUrl: user.telegramPhotoUrl,
          username: user.username,
          coins: user.coins,
          tickets: user.tickets,
          stars: user.stars,
          tonBalance: user.tonBalance,
          tonPending: user.tonPending,
          tonWalletAddress: user.tonWalletAddress,
          currentLevel: user.currentLevel,
          completedLevels: user.completedLevels
        }))
        
        // Store full user data in sessionStorage (temporary)
        sessionStorage.setItem('user', JSON.stringify(user))
        
        console.log('✅ Authenticated as', user.telegramFirstName)
        
        if (onLoginSuccess) {
          onLoginSuccess(user)
        }
      } else {
        throw new Error(response.data.message || 'Authentication failed')
      }
    } catch (err) {
      console.error('Telegram authentication error:', err)
      const errorMessage = err.response?.data?.error || err.message || 'Authentication failed'
      setError(errorMessage)
      
      if (onLoginError) {
        onLoginError(err)
      }
    } finally {
      setLoading(false)
    }
  }

  // Get test data for development
  const getTestData = async () => {
    setLoading(true)
    setError(null)

    try {
      const response = await authAPI.getTelegramTestData(testUserId)
      
      if (response.data.success) {
        console.log('Test data generated successfully')
        return response.data.testData.initData
      }
    } catch (err) {
      console.error('Failed to get test data:', err)
      setError('Failed to get test data')
    } finally {
      setLoading(false)
    }

    return null
  }

  // Authenticate with test data (dev mode only)
  const authenticateWithTestData = async () => {
    setLoading(true)
    setError(null)

    try {
      const testInitData = await getTestData()
      
      if (!testInitData) {
        throw new Error('Failed to generate test data')
      }

      // Use test data for authentication
      const response = await authAPI.telegramAuth(testInitData)
      
      if (response.data.success) {
        const { token, user } = response.data
        
        localStorage.setItem('token', token)
        localStorage.setItem('user', JSON.stringify({
          _id: user._id,
          telegramId: user.telegramId,
          telegramUsername: user.telegramUsername,
          telegramFirstName: user.telegramFirstName,
          telegramPhotoUrl: user.telegramPhotoUrl,
          username: user.username,
          coins: user.coins,
          tickets: user.tickets,
          stars: user.stars,
          currentLevel: user.currentLevel,
          completedLevels: user.completedLevels
        }))
        sessionStorage.setItem('user', JSON.stringify(user))
        
        console.log('✅ Authenticated with test data as', user.telegramFirstName)
        
        if (onLoginSuccess) {
          onLoginSuccess(user)
        }
      } else {
        throw new Error(response.data.message || 'Authentication failed')
      }
    } catch (err) {
      console.error('Test authentication error:', err)
      setError(err.message || 'Authentication failed')
      
      if (onLoginError) {
        onLoginError(err)
      }
    } finally {
      setLoading(false)
    }
  }

  const authenticateWithTestDataAndPreviewTour = async () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('devForceOnboardingPreview', '1')
    }
    await authenticateWithTestData()
  }

  return (
    <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-gradient-to-b from-[#0d1b14] to-[#0a0f0c] pb-20">
      {/* Header */}
      <div className="pt-8 px-6 text-center">
        <h1 className="text-4xl font-bold text-white mb-2">One Move</h1>
        <p className="text-gray-400">Only</p>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 gap-6">
        {/* Status Info */}
        <div className="text-center">
          <div className="mb-4">
            {inTelegram ? (
              <div className="flex items-center justify-center gap-2 text-green-400">
                <span className="material-symbols-outlined">check_circle</span>
                <p className="font-medium">In Telegram Context</p>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 text-yellow-400">
                <span className="material-symbols-outlined">info</span>
                <p className="font-medium">Development Mode</p>
              </div>
            )}
          </div>
          
          <p className="text-gray-300 text-sm mb-4">
            {inTelegram 
              ? 'Authenticating with Telegram...' 
              : 'Use Telegram to play this game'}
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="w-full bg-red-900/20 border border-red-500/50 rounded-lg p-4">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}

        {/* Production - Telegram Context */}
        {inTelegram ? (
          <button
            onClick={authenticateWithTelegram}
            disabled={loading}
            className="w-full py-3 px-4 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-600 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="animate-spin">
                  <span className="material-symbols-outlined">refresh</span>
                </div>
                <span>Authenticating...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined">login</span>
                <span>Continue with Telegram</span>
              </>
            )}
          </button>
        ) : (
          /* Development - Test Mode */
          devMode && (
            <div className="w-full space-y-4">
              <div className="bg-gray-800/30 border border-gray-700/50 rounded-lg p-4">
                <p className="text-gray-300 text-xs font-medium mb-3">DEVELOPMENT MODE</p>
                
                <div className="space-y-3">
                  {/* Test User ID Input */}
                  <div>
                    <label className="block text-gray-400 text-xs mb-1">Test User ID:</label>
                    <input
                      type="number"
                      value={testUserId}
                      onChange={(e) => setTestUserId(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                      placeholder="Enter test user ID"
                      disabled={loading}
                    />
                  </div>

                  {/* Test Login Button */}
                  <button
                    onClick={authenticateWithTestData}
                    disabled={loading}
                    className="w-full py-2 px-4 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white font-bold rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <div className="animate-spin">
                          <span className="material-symbols-outlined text-sm">refresh</span>
                        </div>
                        <span>Authenticating...</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-sm">developer_mode</span>
                        <span>Test Login</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={authenticateWithTestDataAndPreviewTour}
                    disabled={loading}
                    className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-600 text-white font-bold rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <div className="animate-spin">
                          <span className="material-symbols-outlined text-sm">refresh</span>
                        </div>
                        <span>Preparing Preview...</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-sm">visibility</span>
                        <span>Test Login + Bonus Tour Preview</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Info Box */}
              <div className="bg-blue-900/20 border border-blue-500/50 rounded-lg p-3">
                <p className="text-blue-300 text-xs font-medium">ℹ️ Tip: In production, this app runs only in Telegram Mini App</p>
              </div>
            </div>
          )
        )}
      </div>

      {/* Footer */}
      <div className="px-6 py-4 text-center">
        <p className="text-gray-500 text-xs">v1.0 • Telegram Mini App</p>
        <div className="mt-2 text-xs text-gray-400 flex items-center justify-center gap-3">
          <a href="/privacy.html" className="hover:text-gray-200 underline underline-offset-2">Privacy</a>
          <span aria-hidden="true">•</span>
          <a href="/terms.html" className="hover:text-gray-200 underline underline-offset-2">Terms</a>
        </div>
      </div>
    </div>
  )
}

export default TelegramLoginScreen
