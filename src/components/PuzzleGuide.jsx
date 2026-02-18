import React, { useState } from 'react'

const PuzzleGuide = ({ gameState, onClose, onHintAccepted }) => {
  const [currentHintStep, setCurrentHintStep] = useState(0)
  const [hintsRevealed, setHintsRevealed] = useState({})

  const hints = [
    {
      icon: 'info',
      title: 'Understand the Target',
      description: 'Look at the number at the top - that\'s your target score. You need to make that exact number with ONE move.',
      action: `Target: ${gameState.target || '?'}`
    },
    {
      icon: 'touch_app',
      title: 'Select a Piece',
      description: 'Click on a piece (a number) on the board. It will highlight, showing you where it can move.',
      action: 'Try clicking on a piece!'
    },
    {
      icon: 'arrow_forward',
      title: 'Make Your Move',
      description: 'After selecting a piece, click on an empty square to move it there. The resulting line of numbers will create your score.',
      action: 'Move the selected piece to a new position'
    },
    {
      icon: 'calculate',
      title: 'Calculate the Score',
      description: 'When pieces are in a line (horizontally, vertically, or diagonally), their numbers are added together.',
      action: 'Position pieces to make the target number'
    },
    {
      icon: 'done',
      title: 'Solve the Puzzle',
      description: 'If your score matches the target, you win! Remember: you only get ONE move, so think carefully!',
      action: 'Good luck! 🎯'
    }
  ]

  const currentHint = hints[currentHintStep]

  const handleRevealHint = () => {
    setHintsRevealed({ ...hintsRevealed, [currentHintStep]: true })
  }

  const handleNext = () => {
    if (currentHintStep < hints.length - 1) {
      setCurrentHintStep(currentHintStep + 1)
    } else {
      handleClose()
    }
  }

  const handleClose = () => {
    // Mark guide as completed when closing
    localStorage.setItem('puzzleGuideCompleted', 'true')
    onClose?.()
  }

  const handleGotIt = () => {
    onHintAccepted?.()
    handleClose()
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 backdrop-blur-sm">
      <div className="bg-white dark:bg-surface-dark rounded-t-3xl w-full max-w-md shadow-2xl animate-in slide-in-from-bottom duration-300 overflow-hidden max-h-[70vh] flex flex-col">
        {/* Header with close */}
        <div className="flex items-center justify-between p-6 border-b border-zinc-200 dark:border-white/10">
          <div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
              {currentHint.title}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Tip {currentHintStep + 1} of {hints.length}
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Icon */}
          <div className="flex justify-center">
            <div className="w-16 h-16 rounded-full bg-primary/10 dark:bg-primary/5 flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl text-primary">{currentHint.icon}</span>
            </div>
          </div>

          {/* Description */}
          <p className="text-center text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {currentHint.description}
          </p>

          {/* Action hint box */}
          <div className="bg-primary/10 dark:bg-primary/5 border border-primary/30 rounded-xl p-4">
            <p className="text-center font-semibold text-primary text-sm">
              💡 {currentHint.action}
            </p>
          </div>

          {/* Reveal detailed hint button */}
          {!hintsRevealed[currentHintStep] && (
            <button
              onClick={handleRevealHint}
              className="w-full py-2 px-4 text-sm font-semibold text-primary border border-primary rounded-lg hover:bg-primary/5 transition-colors"
            >
              Show more details
            </button>
          )}

          {/* Detailed content */}
          {hintsRevealed[currentHintStep] && (
            <div className="bg-zinc-50 dark:bg-white/5 rounded-xl p-4 space-y-2">
              {currentHintStep === 0 && (
                <>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">Strategy:</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Every puzzle is solvable in one move. Look for pieces that can form a line (horizontal, vertical, or diagonal) that adds up to the target.
                  </p>
                </>
              )}
              {currentHintStep === 1 && (
                <>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">How it works:</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    When you click a piece, it will show you which squares it can move to (usually in a straight line or L-shape like a chess knight).
                  </p>
                </>
              )}
              {currentHintStep === 2 && (
                <>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">Pro tip:</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    After you move a piece, see what numbers are now in a straight line with it (up/down, left/right, or diagonally). Those add up to your score.
                  </p>
                </>
              )}
              {currentHintStep === 3 && (
                <>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">Example:</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    If you move a "3" to be in line with a "5" and a "2", you get 3 + 5 + 2 = 10 points.
                  </p>
                </>
              )}
              {currentHintStep === 4 && (
                <>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">Remember:</p>
                  <ul className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1 list-disc list-inside">
                    <li>Only ONE move allowed per puzzle</li>
                    <li>Faster solutions earn more coins</li>
                    <li>Puzzles get harder as you progress</li>
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        {/* Progress bar */}
        <div className="flex gap-1 px-6 py-3 justify-center">
          {hints.map((_, index) => (
            <div
              key={index}
              className={`h-1.5 rounded-full transition-all ${
                index === currentHintStep
                  ? 'w-6 bg-primary'
                  : index < currentHintStep
                  ? 'w-3 bg-primary/50'
                  : 'w-3 bg-zinc-200 dark:bg-white/10'
              }`}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-3 p-6 border-t border-zinc-200 dark:border-white/10">
          {currentHintStep > 0 && (
            <button
              onClick={() => setCurrentHintStep(currentHintStep - 1)}
              className="flex-1 py-3 px-4 rounded-xl font-bold bg-zinc-100 dark:bg-white/5 text-zinc-900 dark:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
            >
              Back
            </button>
          )}
          {currentHintStep < hints.length - 1 ? (
            <button
              onClick={handleNext}
              className="flex-1 py-3 px-4 rounded-xl font-bold bg-primary text-zinc-900 hover:bg-primary/90 transition-colors"
            >
              Next
            </button>
          ) : (
            <>
              <button
                onClick={handleClose}
                className="flex-1 py-3 px-4 rounded-xl font-bold bg-zinc-100 dark:bg-white/5 text-zinc-900 dark:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
              >
                Close
              </button>
              <button
                onClick={handleGotIt}
                className="flex-1 py-3 px-4 rounded-xl font-bold bg-primary text-zinc-900 hover:bg-primary/90 transition-colors"
              >
                Got it! Play
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default PuzzleGuide
