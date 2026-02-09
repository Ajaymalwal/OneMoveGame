import React from 'react'

const WinScreen = ({ onNextClick, onHomeClick, level = 1, coinsWon = 8 }) => {
  return (
    <div className="relative flex h-[100vh] w-full flex-col items-center justify-center max-w-md mx-auto overflow-hidden p-8 bg-background-light dark:bg-background-dark">
      <div className="flex-1 flex flex-col items-center justify-center w-full">
        <div className="mb-10 flex items-center justify-center">
          <div className="flex items-center justify-center w-36 h-36 rounded-full bg-primary/20 dark:bg-primary/10 shadow-sm ring-8 ring-primary/5 dark:ring-primary/5 backdrop-blur-sm">
            <span className="material-symbols-outlined !text-[88px] text-primary drop-shadow-sm">check</span>
          </div>
        </div>
        <div className="text-center mb-12">
          <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white mb-3">You Solved It!</h1>
          <p className="text-lg font-bold text-primary tracking-wide uppercase">Level {level} Cleared</p>
          <p className="text-sm font-bold text-zinc-500 dark:text-zinc-400 mt-2">+{coinsWon} coins</p>
        </div>
        <div className="w-full max-w-xs">
          <button
            onClick={onNextClick}
            className="w-full bg-primary hover:bg-[#0fd673] active:scale-[0.98] transition-all duration-200 rounded-2xl py-5 shadow-xl shadow-primary/25 dark:shadow-primary/10 flex items-center justify-center group"
          >
            <span className="text-xl font-bold text-zinc-900 tracking-tight">Next Puzzle</span>
          </button>
          <button
            onClick={onHomeClick}
            className="mt-3 w-full rounded-2xl py-4 border-2 border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 font-bold hover:border-primary/40 transition-colors"
          >
            Go Home
          </button>
        </div>
        <div className="mt-8">
          <button className="flex flex-col items-center gap-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors group">
            <span className="material-symbols-outlined !text-[28px] group-hover:scale-110 transition-transform">ios_share</span>
            <span className="text-xs font-bold uppercase tracking-wider opacity-80 group-hover:opacity-100">Share</span>
          </button>
        </div>
      </div>
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden -z-10 opacity-60">
        <div className="absolute top-[15%] left-[10%] w-6 h-6 rounded-full bg-primary/20"></div>
        <div className="absolute top-[25%] right-[15%] w-4 h-4 rounded-full bg-zinc-400/20"></div>
        <div className="absolute bottom-[20%] left-[20%] w-8 h-8 rounded-full bg-primary/10"></div>
      </div>
    </div>
  )
}

export default WinScreen
