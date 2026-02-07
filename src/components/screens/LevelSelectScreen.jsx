import React, { useEffect, useRef } from 'react'

const LevelSelectScreen = ({ completedLevels = [], currentLevel = 1, onLevelSelect, onGoBack }) => {
  const scrollContainerRef = useRef(null)
  
  // Auto-scroll to current level on mount
  useEffect(() => {
    if (scrollContainerRef.current) {
      const currentLevelElement = scrollContainerRef.current.querySelector(`[data-level="${currentLevel}"]`)
      if (currentLevelElement) {
        currentLevelElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }
  }, [currentLevel])

  // Generate levels (starts at 1, goes up to current + 20 for infinite feel)
  const maxVisibleLevel = Math.max(20, currentLevel + 20)
  const levels = Array.from({ length: maxVisibleLevel }, (_, i) => i + 1)

  const getLevelStatus = (level) => {
    if (completedLevels.includes(level)) return 'completed'
    if (level === currentLevel) return 'current'
    if (level < currentLevel) return 'unlocked'
    return 'locked'
  }

  const renderLevel = (level) => {
    const status = getLevelStatus(level)

    if (status === 'completed') {
      return (
        <button
          key={level}
          data-level={level}
          onClick={() => onLevelSelect(level)}
          className="aspect-square rounded-2xl bg-primary flex flex-col items-center justify-center relative shadow-sm shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all duration-200 group"
        >
          <span className="text-3xl font-bold text-zinc-900">{level}</span>
          <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 opacity-80">
            <span className="material-symbols-outlined text-zinc-900 text-[20px]" style={{ fontVariationSettings: "'wght' 700" }}>
              check
            </span>
          </div>
        </button>
      )
    }

    if (status === 'current') {
      return (
        <button
          key={level}
          data-level={level}
          onClick={() => onLevelSelect(level)}
          className="aspect-square rounded-2xl border-[3px] border-primary flex flex-col items-center justify-center relative bg-background-light dark:bg-background-dark hover:bg-primary/5 active:scale-95 transition-all duration-200"
        >
          <span className="text-4xl font-extrabold text-primary drop-shadow-sm">{level}</span>
          <div className="absolute inset-0 rounded-2xl ring-4 ring-primary/20 animate-pulse pointer-events-none"></div>
        </button>
      )
    }

    if (status === 'unlocked') {
      return (
        <button
          key={level}
          data-level={level}
          onClick={() => onLevelSelect(level)}
          className="aspect-square rounded-2xl border-2 border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center relative bg-background-light dark:bg-background-dark hover:bg-primary/5 hover:border-primary active:scale-95 transition-all duration-200"
        >
          <span className="text-3xl font-bold text-zinc-700 dark:text-zinc-300">{level}</span>
        </button>
      )
    }

    // locked
    return (
      <div
        key={level}
        data-level={level}
        className="aspect-square rounded-2xl bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center group select-none"
      >
        <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-600 text-3xl group-hover:scale-110 transition-transform duration-200">
          lock
        </span>
      </div>
    )
  }

  return (
    <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto bg-background-light dark:bg-background-dark">
      {/* Header */}
      <header className="flex items-center p-6 pb-2 justify-between sticky top-0 z-20 bg-background-light/95 dark:bg-background-dark/95 backdrop-blur-md">
        <button
          onClick={onGoBack}
          aria-label="Go back"
          className="flex size-12 shrink-0 items-center justify-start text-zinc-900 dark:text-white active:scale-90 transition-transform duration-100 rounded-full focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          <span className="material-symbols-outlined text-3xl font-bold">chevron_left</span>
        </button>
        <h2 className="text-zinc-900 dark:text-white text-xl font-extrabold leading-tight tracking-tight flex-1 text-center pr-12">
          Select Level
        </h2>
      </header>

      {/* Spacer */}
      <div className="h-4"></div>

      {/* Scrollable Grid Content */}
      <main
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-6 pb-12 no-scrollbar"
      >
        <div className="grid grid-cols-3 gap-4 sm:gap-5 auto-rows-fr">
          {levels.map(renderLevel)}
        </div>
        
        {currentLevel >= maxVisibleLevel - 10 && (
          <div className="mt-8 text-center">
            <p className="text-sm font-medium text-zinc-400 dark:text-zinc-600">
              Keep playing to unlock more levels!
            </p>
          </div>
        )}
      </main>

      {/* Bottom Fade Gradient */}
      <div className="fixed bottom-0 w-full h-8 bg-gradient-to-t from-background-light dark:from-background-dark to-transparent pointer-events-none max-w-md mx-auto"></div>
    </div>
  )
}

export default LevelSelectScreen
