import React from 'react'

const HomeScreen = ({ onPlayClick, onDailyPuzzleClick, onTicketShopClick, ticketShopCost = 100 }) => {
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
            onClick={onTicketShopClick}
            className="w-full h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-base font-bold tracking-wide transition-colors duration-200 flex items-center justify-center gap-2 border border-blue-200 dark:border-blue-700/40"
          >
            <span className="material-symbols-outlined text-[24px]">confirmation_number</span>
            <span>Ticket Shop • {ticketShopCost} Coins</span>
          </button>
        </div>
      </div>

        <p className="text-gray-400 dark:text-gray-600 text-sm font-medium">v1.0</p>
      </div>
    </div>
  )
}

export default HomeScreen
