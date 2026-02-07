import React, { useEffect, useState } from 'react'
import RetryModal from '../RetryModal'

const FailScreen = ({
  coins,
  onRetryClick,
  onGoHomeClick,
  retryWaitSeconds = 6,
  retryCoinCost = 10,
  canRetry = true,
  onSkipWaitWithAd,
  onSkipWaitWithCoins
}) => {
  const [timeLeft, setTimeLeft] = useState(retryWaitSeconds)

  useEffect(() => {
    setTimeLeft(retryWaitSeconds)
  }, [retryWaitSeconds])

  useEffect(() => {
    if (timeLeft <= 0) return

    const timer = setTimeout(() => {
      setTimeLeft(prev => Math.max(0, prev - 1))
    }, 1000)

    return () => clearTimeout(timer)
  }, [timeLeft])

  const retryDisabled = timeLeft > 0
  const retryStatusText = timeLeft > 0
    ? `Retry available in ${timeLeft}s`
    : 'Retry available now'
  const canAffordCoins = coins >= retryCoinCost

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      <header className="flex items-center justify-between p-6 pb-2 z-10">
        <div className="flex flex-col">
          <span className="text-zinc-500 dark:text-zinc-400 text-sm font-semibold tracking-wide uppercase">Goal</span>
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">Target: 16</h2>
        </div>
        <button className="group flex items-center justify-center w-12 h-12 rounded-full bg-white dark:bg-white/5 shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer text-zinc-900 dark:text-white border border-zinc-100 dark:border-white/10">
          <span className="material-symbols-outlined !text-[28px]">pause</span>
        </button>
      </header>
      <div className="flex flex-col items-center justify-center pt-8 pb-4">
        <h1 className="text-zinc-300 dark:text-zinc-700 tracking-tight text-[32px] font-extrabold leading-tight px-4 text-center drop-shadow-sm">
          0 MOVES LEFT
        </h1>
        <p className="text-zinc-400 dark:text-zinc-600 text-sm font-medium mt-1">Out of moves</p>
      </div>
      <main className="flex-1 flex flex-col justify-center px-6 opacity-50 blur-[1px] transition-all duration-500">
        <div className="grid grid-cols-4 gap-3 w-full aspect-square max-w-[360px] mx-auto bg-zinc-200/50 dark:bg-white/5 p-3 rounded-2xl border border-zinc-100 dark:border-white/5">
          {/* Placeholder grid - in real app, this would be the actual game grid */}
          {[...Array(16)].map((_, idx) => (
            <div key={idx} className="group relative bg-white dark:bg-white/10 rounded-lg shadow-sm border-b-4 border-zinc-100 dark:border-black/20 flex items-center justify-center aspect-square">
              <span className="text-2xl sm:text-3xl font-bold text-zinc-800 dark:text-zinc-100">{Math.floor(Math.random() * 9) + 1}</span>
            </div>
          ))}
        </div>
      </main>
      <footer className="pb-8 pt-4 px-6 flex justify-center gap-6 opacity-50 blur-[1px]">
        <button className="flex flex-col items-center gap-1 group pointer-events-none">
          <div className="w-14 h-14 rounded-full bg-white dark:bg-white/5 shadow-sm border border-zinc-100 dark:border-white/10 flex items-center justify-center">
            <span className="material-symbols-outlined text-zinc-700 dark:text-zinc-300">undo</span>
          </div>
          <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Undo</span>
        </button>
        <button className="flex flex-col items-center gap-1 group pointer-events-none">
          <div className="w-14 h-14 rounded-full bg-white dark:bg-white/5 shadow-sm border border-zinc-100 dark:border-white/10 flex items-center justify-center">
            <span className="material-symbols-outlined text-zinc-700 dark:text-zinc-300">restart_alt</span>
          </div>
          <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Reset</span>
        </button>
      </footer>
      <RetryModal
        icon="heart_broken"
        iconClassName="text-zinc-200 dark:text-zinc-700"
        iconContainerClassName="mb-6 flex items-center justify-center"
        title="So close!"
        message={(
          <span>
            <span className="block">{retryStatusText}</span>
            <span className="block mt-1">Free retry unlocks after the timer.</span>
          </span>
        )}
        messageClassName="text-sm text-zinc-500 dark:text-zinc-400 mb-6"
        primaryLabel="Watch Ad to Retry"
        onPrimary={onSkipWaitWithAd}
        primaryButtonClassName="w-full py-4 bg-primary hover:bg-[#0fdc75] disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] rounded-2xl shadow-lg shadow-primary/20 transition-all mb-4 group relative overflow-hidden"
        adLabel="Free Retry"
        onAd={onRetryClick}
        adDisabled={retryDisabled}
        coinLabel={`Retry for ${retryCoinCost} coins`}
        onCoin={onSkipWaitWithCoins}
        coinDisabled={!canAffordCoins}
        coinHint={!canAffordCoins ? 'Not enough coins' : ''}
        footerLabel="Back to Levels"
        onFooter={onGoHomeClick}
        overlayClassName="bg-zinc-200/60 dark:bg-black/70 backdrop-blur-sm"
        cardClassName="relative w-full max-w-[340px] bg-white dark:bg-zinc-900 rounded-[32px] p-8 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.1)] dark:shadow-[0_20px_60px_-15px_rgba(0,0,0,0.5)] flex flex-col items-center text-center border border-zinc-100 dark:border-white/5 ring-1 ring-black/5 dark:ring-white/5"
      />
    </div>
  )
}

export default FailScreen
