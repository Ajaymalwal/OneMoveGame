import React from 'react'

const HomeScreen = ({ onPlayClick, onDailyPuzzleClick, onStoreClick }) => {
  return (
    <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
      {/* Header: Leaderboard Icon */}

      {/* Main Content Area: Centered */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 -mt-10">
        {/* Headline */}
        <div className="mb-12 text-center">
          <h1 className="text-[#0d1b14] dark:text-white tracking-tight text-[42px] font-extrabold leading-[1.1]">
            One Move<br />Only
          </h1>
        </div>

        {/* Action Buttons */}
        <div className="w-full flex flex-col gap-4">
          {/* Primary Action: Play */}
          <button 
            onClick={onPlayClick}
            className="relative w-full h-16 rounded-2xl bg-primary hover:bg-[#0fd671] active:bg-[#0cb560] text-[#0d1b14] text-xl font-bold tracking-wide shadow-glow transition-all duration-200 transform active:scale-[0.98] flex items-center justify-center overflow-hidden group"
          >
            <span className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200"></span>
            <span className="material-symbols-outlined mr-2 text-[28px]">play_arrow</span>
            <span>Play</span>
          </button>

          {/* Secondary Action: Daily Puzzle */}
          <button 
            onClick={onDailyPuzzleClick}
            className="w-full h-14 rounded-2xl bg-gray-100 dark:bg-surface-dark hover:bg-gray-200 dark:hover:bg-[#233b2e] text-[#0d1b14] dark:text-gray-200 text-lg font-bold tracking-wide transition-colors duration-200 flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-[24px]">calendar_today</span>
            <span>Daily Puzzle</span>
          </button>

          <button
            onClick={onStoreClick}
            className="w-full h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-base font-bold tracking-wide transition-colors duration-200 flex items-center justify-center gap-2 border border-emerald-200 dark:border-emerald-700/40"
          >
            <span className="material-symbols-outlined text-[24px]">storefront</span>
            <span>Store • Multi-currency</span>
          </button>
        </div>
      </div>
        <div className="pb-3 text-center">
          <p className="text-gray-400 dark:text-gray-600 text-sm font-medium">v1.0</p>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-500 flex items-center justify-center gap-3">
            <a href="/privacy.html" className="hover:text-gray-700 dark:hover:text-gray-300 underline underline-offset-2">Privacy</a>
            <span aria-hidden="true">•</span>
            <a href="/terms.html" className="hover:text-gray-700 dark:hover:text-gray-300 underline underline-offset-2">Terms</a>
          </div>
        </div>
      </div>
    </div>
  )
}

export default HomeScreen
