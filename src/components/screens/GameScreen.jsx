import React, { useState, useEffect, useMemo, useRef } from 'react'
import Grid from '../Grid'
import PuzzleDebugOverlay from '../PuzzleDebugOverlay'
import PuzzleGuide from '../PuzzleGuide'
import RetryModal from '../RetryModal'
import {
  rotateRowLeft,
  rotateRowRight,
  rotateColUp,
  rotateColDown,
  checkWinCondition,
  validatePuzzle,
  generatePuzzle,
} from '../../utils/gameLogic'
import { showInterstitialAd, showSmallAd } from '../../services/ads'
import { trackEvent } from '../../services/analytics'
import { userAPI } from '../../services/api'

const GameScreen = ({
  gameState,
  setGameState,
  onWin,
  onLose,
  onGoHome,
  onRetry,
  onTimeout,
  onTimeoutRetryWithCoins,
  coins = 0,
  retryCoinCost = 0,
  config
}) => {
  const [showDirections, setShowDirections] = useState(false)
  const [moveExecuted, setMoveExecuted] = useState(false)
  const [showHelpGuide, setShowHelpGuide] = useState(false)
  const [showPuzzleGuide, setShowPuzzleGuide] = useState(() => {
    // Show puzzle guide only on first puzzle (level 1) and only once
    if (gameState?.currentLevel !== 1) return false
    const hasSeenGuide = localStorage.getItem('puzzleGuideCompleted')
    return !hasSeenGuide
  })
  const [helpStep, setHelpStep] = useState(0)
  const [puzzleValidation, setPuzzleValidation] = useState(null)
  const [isShuffling, setIsShuffling] = useState(false)
  const [hintMessage, setHintMessage] = useState('')
  const [isHintPurchasing, setIsHintPurchasing] = useState(false)
  const [isSolutionPurchasing, setIsSolutionPurchasing] = useState(false)
  const [timeLeft, setTimeLeft] = useState(() => config?.timers?.gameTimeLimitSeconds ?? 60)
  const [timedOut, setTimedOut] = useState(false)
  const [isTimeoutRetrying, setIsTimeoutRetrying] = useState(false)
  const timeoutNotifiedRef = useRef(false)

  const timeLimitSeconds = useMemo(() => (
    gameState?.currentLevel === 1
      ? Math.max(120, config?.timers?.gameTimeLimitSeconds ?? 60)
      : config?.timers?.gameTimeLimitSeconds ?? 60
  ), [config, gameState?.currentLevel])

  const solution = useMemo(() => {
    if (puzzleValidation?.solution) return puzzleValidation.solution
    const validation = validatePuzzle(gameState.grid, gameState.target)
    return validation?.solution || null
  }, [gameState.grid, gameState.target, puzzleValidation])

  const solutionLineLabel = useMemo(() => {
    if (!solution) return ''
    const line = solution.type === 'row' ? 'Row' : 'Column'
    const index = Number.isInteger(solution.index) ? solution.index + 1 : '?'
    return `${line} ${index}`
  }, [solution])

  // Check puzzle validity on mount and when grid changes
  useEffect(() => {
    const validation = validatePuzzle(gameState.grid, gameState.target)
    setPuzzleValidation(validation)
    setHintMessage('')
    
    if (process.env.NODE_ENV === 'development') {
      console.log('🧪 PUZZLE VALIDATION CHECK:', {
        level: gameState.currentLevel,
        target: gameState.target,
        gridSize: gameState.grid.length,
        valid: validation.valid,
        movesFound: validation.movesFound,
        reason: validation.reason,
        solution: validation.solution,
        allMoves: validation.allMoves?.map(m => `${m.type === 'row' ? '→Row' : '↕Col'} ${m.index} ${m.direction.toUpperCase()}`).join(', ')
      })
      
      // Log the actual grid
      console.log('📊 Current Grid:', gameState.grid)
      console.log('🎯 Target:', gameState.target)
    }
  }, [gameState.grid, gameState.target, gameState.currentLevel])

  useEffect(() => {
    if (!puzzleValidation || puzzleValidation.valid || isShuffling) return
    handleShufflePuzzle()
  }, [puzzleValidation, isShuffling])

  // Reset timer when component mounts or grid changes (new puzzle)
  useEffect(() => {
    setTimeLeft(timeLimitSeconds)
    setTimedOut(false)
    setMoveExecuted(false)
  }, [timeLimitSeconds])

  useEffect(() => {
    // Pause timer if help guide or puzzle guide is showing
    if (showHelpGuide || showPuzzleGuide) return
    if (moveExecuted || timedOut) return
    if (timeLimitSeconds <= 0) return
    if (timeLeft <= 0) {
      setTimedOut(true)
      return
    }

    const timer = setTimeout(() => {
      setTimeLeft(prev => Math.max(0, prev - 1))
    }, 1000)

    return () => clearTimeout(timer)
  }, [timeLeft, moveExecuted, timedOut, timeLimitSeconds, showHelpGuide, showPuzzleGuide])

  useEffect(() => {
    if (!timedOut) {
      timeoutNotifiedRef.current = false
      return
    }
    if (!onTimeout || timeoutNotifiedRef.current) return
    timeoutNotifiedRef.current = true
    onTimeout()
  }, [timedOut, onTimeout])

  const handleSelectType = (type) => {
    trackEvent('game_select_type', { type, level: gameState.currentLevel })
    setGameState(prev => ({
      ...prev,
      selectedType: type,
      selectedRow: type === 'row' ? 0 : null,
      selectedCol: type === 'column' ? 0 : null,
    }))
  }

  const handleRowClick = (rowIndex) => {
    if (moveExecuted) return
    if (gameState.selectedType !== 'row') return
    if (!puzzleValidation?.valid) return // Disable if puzzle is invalid
    
    trackEvent('game_select_row', { rowIndex, level: gameState.currentLevel })
    setGameState(prev => ({
      ...prev,
      selectedRow: rowIndex,
      selectedCol: null,
    }))
    setShowDirections(true)
  }

  const handleColClick = (colIndex) => {
    if (moveExecuted) return
    if (gameState.selectedType !== 'column') return
    if (!puzzleValidation?.valid) return // Disable if puzzle is invalid
    
    trackEvent('game_select_col', { colIndex, level: gameState.currentLevel })
    setGameState(prev => ({
      ...prev,
      selectedCol: colIndex,
      selectedRow: null,
    }))
    setShowDirections(true)
  }

  const handleShufflePuzzle = async () => {
    trackEvent('game_shuffle', { level: gameState.currentLevel })
    setIsShuffling(true)
    setPuzzleValidation(null)
    
    // Generate a new puzzle with same level and target
    const newPuzzle = generatePuzzle(gameState.currentLevel)
    
    setGameState(prev => ({
      ...prev,
      grid: newPuzzle.grid,
      moveCount: 0,
      selectedRow: null,
      selectedCol: null,
      selectedType: null,
      undoAvailable: false,
    }))
    
    setIsShuffling(false)
  }

  const getSolution = () => {
    return solution
  }

  const handleHint = () => {
    const solution = getSolution()
    if (!solution) return
    if (isHintPurchasing) return
    if (gameState.currentLevel === 1 && !gameState.freeHintUsed) {
      setGameState(prev => ({
        ...prev,
        freeHintUsed: true
      }))
      setHintMessage(`Free hint: start with ${solutionLineLabel}.`)
      trackEvent('first_level_free_hint', { level: gameState.currentLevel })
      return
    }
    setIsHintPurchasing(true)
    userAPI.purchaseItem('main_hint_t1', 'coins', { source: 'game_hint' })
      .then((response) => {
        const balances = response?.data?.balances || {}
        setGameState(prev => ({
          ...prev,
          hintUsed: true,
          coins: balances.coins ?? prev.coins,
          stars: balances.stars ?? prev.stars
        }))
        setHintMessage(`Hint: ${solution.type === 'row' ? 'Row' : 'Column'} contains the solution.`)
      })
      .catch((error) => {
        console.error('Hint purchase failed:', error)
        alert(error?.response?.data?.message || 'Hint purchase failed')
      })
      .finally(() => {
        setIsHintPurchasing(false)
      })
  }

  const handleShowSolutionPurchase = async () => {
    const solution = getSolution()
    if (!solution || isSolutionPurchasing) return
    setIsSolutionPurchasing(true)
    try {
      const response = await userAPI.purchaseItem('main_show_solution', 'coins', { source: 'game_solution' })
      const balances = response?.data?.balances || {}
      setGameState(prev => ({
        ...prev,
        solutionAdViewed: true,
        coins: balances.coins ?? prev.coins,
        stars: balances.stars ?? prev.stars
      }))
      const directionLabel = solution.direction?.toUpperCase() || ''
      const indexLabel = Number.isInteger(solution.index) ? solution.index + 1 : ''
      setHintMessage(`Solution: ${solution.type === 'row' ? 'Row' : 'Column'} ${indexLabel} ${directionLabel}`.trim())
    } catch (error) {
      console.error('Solution purchase failed:', error)
      alert(error?.response?.data?.message || 'Solution purchase failed')
    } finally {
      setIsSolutionPurchasing(false)
    }
  }

  const handleShowSolutionWithAd = async () => {
    const solution = getSolution()
    if (!solution) return
    try {
      await showInterstitialAd({ requestVar: 'main_show_solution' })
      setGameState(prev => ({
        ...prev,
        solutionAdViewed: true
      }))
      const directionLabel = solution.direction?.toUpperCase() || ''
      const indexLabel = Number.isInteger(solution.index) ? solution.index + 1 : ''
      setHintMessage(`Solution: ${solution.type === 'row' ? 'Row' : 'Column'} ${indexLabel} ${directionLabel}`.trim())
    } catch (error) {
      console.error('Solution ad failed:', error)
      alert('Ad failed to load. Please try again.')
    }
  }

  const executeRotation = (direction) => {
    trackEvent('game_execute_move', {
      direction,
      level: gameState.currentLevel,
      selectedRow: gameState.selectedRow,
      selectedCol: gameState.selectedCol
    })
    let newGrid = gameState.grid
    const { selectedRow, selectedCol } = gameState

    if (selectedRow !== null) {
      if (direction === 'left') newGrid = rotateRowLeft(newGrid, selectedRow)
      else if (direction === 'right') newGrid = rotateRowRight(newGrid, selectedRow)
    } else if (selectedCol !== null) {
      if (direction === 'up') newGrid = rotateColUp(newGrid, selectedCol)
      else if (direction === 'down') newGrid = rotateColDown(newGrid, selectedCol)
    }

    const lastMove = {
      type: selectedRow !== null ? 'row' : 'column',
      index: selectedRow !== null ? selectedRow : selectedCol,
      direction
    }

    setGameState(prev => ({
      ...prev,
      grid: newGrid,
      moveCount: prev.moveCount + 1,
      undoAvailable: true,
      lastMove
    }))
    setMoveExecuted(true)
    setShowDirections(false)

    // Check win condition after a short delay for animation
    setTimeout(() => {
      if (checkWinCondition(newGrid, gameState.target)) {
        onWin(lastMove)
      } else {
        onLose(lastMove)
      }
    }, 300)
  }

  const handleTimeoutRetry = async () => {
    if (!onRetry) return
    trackEvent('retry_ad_small', { level: gameState.currentLevel })
    setIsTimeoutRetrying(true)
    try {
      await showSmallAd({ requestVar: 'timeout_retry' })
      setTimedOut(false)
      setMoveExecuted(false)
      setTimeLeft(timeLimitSeconds)
      onRetry()
    } catch (error) {
      console.error('Timeout ad failed:', error)
      alert('Ad failed to load. Please try again.')
    } finally {
      setIsTimeoutRetrying(false)
    }
  }

  const handleTimeoutRetryWithCoins = async () => {
    if (!onTimeoutRetryWithCoins) return
    trackEvent('retry_coin_small', { level: gameState.currentLevel, cost: retryCoinCost })
    setIsTimeoutRetrying(true)
    try {
      const didRetry = await onTimeoutRetryWithCoins()
      if (didRetry !== false) {
        setTimedOut(false)
        setMoveExecuted(false)
        setTimeLeft(timeLimitSeconds)
      }
    } catch (error) {
      console.error('Timeout coin retry failed:', error)
    } finally {
      setIsTimeoutRetrying(false)
    }
  }

  const helpSteps = [
    {
      title: 'Welcome!',
      description: 'Your goal is to make at least one row or column sum to the target number in just ONE move!',
      icon: 'touch_app'
    },
    {
      title: 'Choose Row or Column',
      description: 'First, decide if you want to rotate a ROW (left/right) or a COLUMN (up/down).',
      icon: 'grid_on'
    },
    {
      title: 'Select Your Target',
      description: 'Click on the row or column you want to rotate.',
      icon: 'touch_app'
    },
    {
      title: 'Choose Direction',
      description: 'Pick a direction - Left/Right for rows, Up/Down for columns.',
      icon: 'arrows'
    },
    {
      title: 'Make Your Move',
      description: `The numbers will rotate. If any row or column sums to ${gameState.target}, you WIN! Otherwise, you get 1 coin for trying.`,
      icon: 'check_circle'
    },
    {
      title: 'Good Luck!',
      description: 'Remember: Only ONE move per puzzle. Think carefully before you rotate!',
      icon: 'star'
    }
  ]

  const movesLeft = 1 - gameState.moveCount
  const minutes = String(Math.floor(timeLeft / 60)).padStart(2, '0')
  const seconds = String(timeLeft % 60).padStart(2, '0')
  const canRetryWithCoins = Boolean(onTimeoutRetryWithCoins) && coins >= retryCoinCost

  return (
    <div className="relative flex h-[100dvh] min-h-[100dvh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      {/* Debug Overlay (dev only) */}
      <PuzzleDebugOverlay grid={gameState.grid} target={gameState.target} level={gameState.currentLevel} />

      {/* Puzzle Guide (First puzzle only) */}
      {showPuzzleGuide && (
        <PuzzleGuide
          gameState={gameState}
          solution={solution}
          onClose={() => setShowPuzzleGuide(false)}
          onHintAccepted={() => setShowPuzzleGuide(false)}
        />
      )}

      {/* Help Guide Modal */}
      {showHelpGuide && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/40 dark:bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-surface-dark rounded-3xl p-8 max-w-xs shadow-2xl flex flex-col items-center text-center relative">
            {/* Close button */}
            <button
              onClick={() => setShowHelpGuide(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            >
              <span className="material-symbols-outlined text-zinc-500 dark:text-zinc-400">close</span>
            </button>

            {/* Step indicator */}
            <div className="mb-4 flex gap-1">
              {helpSteps.map((_, idx) => (
                <div
                  key={idx}
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    idx === helpStep ? 'bg-primary' : 'bg-zinc-200 dark:bg-zinc-700'
                  }`}
                ></div>
              ))}
            </div>

            {/* Icon */}
            <div className="mb-6 w-16 h-16 rounded-full bg-primary/20 dark:bg-primary/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl text-primary">
                {helpSteps[helpStep].icon}
              </span>
            </div>

            {/* Content */}
            <h2 className="text-2xl font-extrabold text-zinc-900 dark:text-white mb-3">
              {helpSteps[helpStep].title}
            </h2>
            <p className="text-zinc-600 dark:text-zinc-400 mb-8">
              {helpSteps[helpStep].description}
            </p>

            {/* Navigation */}
            <div className="w-full flex gap-3 items-center">
              {helpStep > 0 && (
                <button
                  onClick={() => setHelpStep(helpStep - 1)}
                  className="flex-1 py-3 px-4 bg-zinc-200 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/20 text-zinc-900 dark:text-white font-bold rounded-xl transition-colors"
                >
                  Back
                </button>
              )}
              {helpStep < helpSteps.length - 1 ? (
                <button
                  onClick={() => setHelpStep(helpStep + 1)}
                  className="flex-1 py-3 px-4 bg-primary hover:bg-primary-dark text-zinc-900 font-bold rounded-xl transition-colors"
                >
                  Next
                </button>
              ) : (
                <button
                  onClick={() => setShowHelpGuide(false)}
                  className="flex-1 py-3 px-4 bg-primary hover:bg-primary-dark text-zinc-900 font-bold rounded-xl transition-colors"
                >
                  Got it!
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-2 z-10">
        <div className="flex flex-col">
          <span className="text-zinc-500 dark:text-zinc-400 text-xs font-bold tracking-wider uppercase">Goal</span>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">Target: {gameState.target}</h2>
        </div>
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
          {timeLimitSeconds > 0 && (
            <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1 bg-zinc-100 dark:bg-white/5 rounded-full border border-zinc-200 dark:border-white/10 shadow-sm">
              <span className="material-symbols-outlined text-zinc-500 text-[16px] sm:text-[18px]">timer</span>
              <span className="text-xs sm:text-sm font-bold text-zinc-700 dark:text-zinc-300 leading-none">{minutes}:{seconds}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 pl-2 pr-2 sm:pr-3 py-1 bg-amber-100 dark:bg-amber-900/30 rounded-full border border-amber-200 dark:border-amber-700/50 shadow-sm">
            <span className="material-symbols-outlined text-amber-500 text-[18px] sm:text-[20px]">monetization_on</span>
            <span className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-400 leading-none">{gameState.coins}</span>
          </div>
          <button 
            onClick={() => {
              trackEvent('help_open', { level: gameState.currentLevel })
              setShowHelpGuide(true)
            }}
            className="flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white dark:bg-white/10 shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer text-zinc-900 dark:text-white border border-zinc-100 dark:border-white/10"
            title="Help"
          >
            <span className="material-symbols-outlined text-[20px] sm:text-[24px]">help</span>
          </button>
          {gameState.currentLevel === 1 && (
            <button 
              onClick={() => {
                trackEvent('puzzle_guide_open', { level: gameState.currentLevel })
                setShowPuzzleGuide(true)
              }}
              className="flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-primary/10 dark:bg-primary/10 shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer text-primary border border-primary/30"
              title="Puzzle Guide"
            >
              <span className="material-symbols-outlined text-[20px] sm:text-[24px]">info</span>
            </button>
          )}
          <button 
            onClick={onGoHome}
            className="flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white dark:bg-white/10 shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer text-zinc-900 dark:text-white border border-zinc-100 dark:border-white/10"
          >
            <span className="material-symbols-outlined text-[20px] sm:text-[24px]">pause</span>
          </button>
        </div>
      </header>

      {/* Move Indicator */}
      <div className="flex flex-col items-center justify-center pt-6 pb-2 animate-fade-in-down">
        <h1 className="text-primary tracking-tight text-[32px] font-black leading-tight px-4 text-center drop-shadow-sm uppercase">
          {movesLeft} MOVE LEFT
        </h1>
        <p className="text-zinc-400 dark:text-zinc-500 text-xs font-semibold tracking-wide uppercase mt-1">
          {gameState.selectedType === 'row' && 'Select a row to rotate'}
          {gameState.selectedType === 'column' && 'Select a column to rotate'}
          {!gameState.selectedType && 'Choose row or column'}
        </p>
      </div>

      {/* Hint Controls */}
      {!moveExecuted && puzzleValidation?.valid && (
        <div className="px-6 pb-2 flex flex-col items-center gap-2">
          <div className="flex items-center gap-3">
            <button
              onClick={handleHint}
              disabled={isHintPurchasing}
              className="px-4 py-2 rounded-xl bg-white dark:bg-surface-dark border border-zinc-200 dark:border-white/10 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:border-primary transition-colors"
            >
              {isHintPurchasing
                ? 'Buying Hint...'
                : gameState.currentLevel === 1 && !gameState.freeHintUsed
                  ? 'Free Hint'
                  : 'Hint (Coins/Stars/TON)'}
            </button>
            <button
              onClick={handleShowSolutionPurchase}
              disabled={isSolutionPurchasing}
              className="px-4 py-2 rounded-xl bg-primary text-zinc-900 text-xs font-bold hover:bg-primary-dark transition-colors"
            >
              {isSolutionPurchasing ? 'Buying...' : 'Show Solution (Coins/Stars/TON)'}
            </button>
            <button
              onClick={handleShowSolutionWithAd}
              className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-white/10 border border-zinc-200 dark:border-white/10 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:border-primary transition-colors"
            >
              Show Solution (Ad)
            </button>
          </div>
          {hintMessage && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
              {hintMessage}
            </p>
          )}
          {gameState.currentLevel === 1 && !hintMessage && solutionLineLabel && (
            <p className="text-xs font-semibold text-primary text-center">
              First puzzle assist: try checking {solutionLineLabel}.
            </p>
          )}
        </div>
      )}

      {/* Row/Column Selection Buttons */}
      {!moveExecuted && !gameState.selectedType && puzzleValidation?.valid && (
        <div className="flex justify-center gap-4 px-6 pb-4">
          <button
            onClick={() => handleSelectType('row')}
            className="flex items-center gap-2 px-6 py-3 bg-white dark:bg-surface-dark rounded-2xl border-2 border-zinc-200 dark:border-white/10 hover:border-primary text-zinc-900 dark:text-white font-bold transition-all hover:scale-105"
          >
            <span className="material-symbols-outlined">arrow_back</span>
            Row
          </button>
          <button
            onClick={() => handleSelectType('column')}
            className="flex items-center gap-2 px-6 py-3 bg-white dark:bg-surface-dark rounded-2xl border-2 border-zinc-200 dark:border-white/10 hover:border-primary text-zinc-900 dark:text-white font-bold transition-all hover:scale-105"
          >
            <span className="material-symbols-outlined">arrow_upward</span>
            Column
          </button>
        </div>
      )}

      {timedOut && (
        <RetryModal
          icon="timer_off"
          iconClassName="text-red-500"
          title="Time's Up!"
          message="Choose how you want to retry this level."
          adLabel={isTimeoutRetrying ? 'Loading Ad...' : 'Watch Ad to Retry'}
          onAd={handleTimeoutRetry}
          adDisabled={isTimeoutRetrying}
          adButtonClassName="w-full py-3 bg-primary hover:bg-primary-dark disabled:opacity-60 text-zinc-900 font-bold rounded-2xl transition-colors flex items-center justify-center gap-2 group"
          adLabelClassName="text-sm font-bold text-zinc-900 tracking-wide"
          coinLabel={`Retry for ${retryCoinCost} coins`}
          onCoin={handleTimeoutRetryWithCoins}
          coinDisabled={isTimeoutRetrying || !canRetryWithCoins}
          coinHint={!canRetryWithCoins ? 'Not enough coins' : ''}
          coinLabelClassName="text-sm font-semibold text-zinc-700 dark:text-zinc-300"
          coinButtonClassName="mt-3 w-full py-3 bg-transparent border-2 border-zinc-200 dark:border-white/10 rounded-2xl text-zinc-700 dark:text-zinc-300 font-semibold disabled:opacity-60 flex items-center justify-center gap-2 group"
          footerLabel="Exit"
          onFooter={onGoHome}
        />
      )}

      {/* Grid with controls */}
      <main className="flex-1 flex flex-col justify-center items-center w-full px-10 relative">
        <div className="relative w-full aspect-square max-w-[340px]">
          {/* Row arrows - top */}
          {gameState.selectedType === 'column' && (
            <div className="absolute -top-7 left-3 right-3 flex justify-between gap-3 h-6">
              {[0, 1, 2, 3].map((col) => (
                <div key={`top-${col}`} className="flex-1 flex justify-center items-end opacity-40 hover:opacity-100 transition-opacity cursor-pointer group">
                  <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 text-xl group-hover:text-primary transition-colors">arrow_drop_down</span>
                </div>
              ))}
            </div>
          )}

          {/* Column arrows - left and right */}
          {gameState.selectedType === 'row' && (
            <>
              <div className="absolute top-3 bottom-3 -left-7 w-6 flex flex-col justify-between gap-3 z-20">
                {[0, 1, 2, 3].map((row) => (
                  <div key={`left-${row}`} className="flex-1 flex items-center justify-end opacity-40">
                    <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 text-xl">arrow_right</span>
                  </div>
                ))}
              </div>

              <div className="absolute top-3 bottom-3 -right-7 w-6 flex flex-col justify-between gap-3 z-20">
                {[0, 1, 2, 3].map((row) => (
                  <div key={`right-${row}`} className="flex-1 flex items-center justify-start opacity-40">
                    <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 text-xl">arrow_left</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Row arrows - bottom */}
          {gameState.selectedType === 'column' && (
            <div className="absolute -bottom-7 left-3 right-3 flex justify-between gap-3 h-6">
              {[0, 1, 2, 3].map((col) => (
                <div key={`bottom-${col}`} className="flex-1 flex justify-center items-start opacity-40">
                  <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 text-xl">arrow_drop_up</span>
                </div>
              ))}
            </div>
          )}

          {/* Grid */}
          <div className="grid grid-cols-4 gap-3 w-full h-full bg-zinc-200/50 dark:bg-white/5 p-3 rounded-2xl border border-zinc-100 dark:border-white/5 relative z-10">
            {gameState.grid.map((row, rowIdx) => (
              row.map((value, colIdx) => {
                const isSelected = (gameState.selectedRow === rowIdx || gameState.selectedCol === colIdx) && !moveExecuted
                const isClickable = gameState.selectedType === 'row' || gameState.selectedType === 'column'
                
                return (
                  <div
                    key={`${rowIdx}-${colIdx}`}
                    className={`group relative bg-white dark:bg-white/10 rounded-lg shadow-sm border-b-4 flex items-center justify-center aspect-square transition-all ${
                      isSelected
                        ? 'border-primary/20 dark:border-primary/20 ring-2 ring-primary ring-offset-2 ring-offset-[#f6f8f7] dark:ring-offset-[#102219] z-10'
                        : 'border-zinc-100 dark:border-black/20'
                    } ${isClickable && !moveExecuted ? 'cursor-pointer hover:border-primary/20' : ''}`}
                    onClick={() => {
                      if (gameState.selectedType === 'row') {
                        handleRowClick(rowIdx)
                      } else if (gameState.selectedType === 'column') {
                        handleColClick(colIdx)
                      }
                    }}
                  >
                    <span className="text-2xl sm:text-3xl font-bold text-zinc-800 dark:text-zinc-100">{value}</span>
                  </div>
                )
              })
            ))}
          </div>

          {/* Direction buttons - appears after selection */}
          {showDirections && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex gap-4 z-30">
              {gameState.selectedRow !== null && (
                <>
                  <button
                    onClick={() => executeRotation('left')}
                    className="animate-pop-in w-12 h-12 bg-primary hover:bg-primary-dark text-background-dark rounded-full shadow-lg shadow-primary/30 flex items-center justify-center active:scale-90 transition-all ring-4 ring-white dark:ring-background-dark"
                  >
                    <span className="material-symbols-outlined text-2xl font-bold">arrow_back</span>
                  </button>
                  <button
                    onClick={() => executeRotation('right')}
                    className="animate-pop-in w-12 h-12 bg-primary hover:bg-primary-dark text-background-dark rounded-full shadow-lg shadow-primary/30 flex items-center justify-center active:scale-90 transition-all ring-4 ring-white dark:ring-background-dark"
                  >
                    <span className="material-symbols-outlined text-2xl font-bold">arrow_forward</span>
                  </button>
                </>
              )}
              {gameState.selectedCol !== null && (
                <>
                  <button
                    onClick={() => executeRotation('up')}
                    className="animate-pop-in w-12 h-12 bg-primary hover:bg-primary-dark text-background-dark rounded-full shadow-lg shadow-primary/30 flex items-center justify-center active:scale-90 transition-all ring-4 ring-white dark:ring-background-dark"
                  >
                    <span className="material-symbols-outlined text-2xl font-bold">arrow_upward</span>
                  </button>
                  <button
                    onClick={() => executeRotation('down')}
                    className="animate-pop-in w-12 h-12 bg-primary hover:bg-primary-dark text-background-dark rounded-full shadow-lg shadow-primary/30 flex items-center justify-center active:scale-90 transition-all ring-4 ring-white dark:ring-background-dark"
                  >
                    <span className="material-symbols-outlined text-2xl font-bold">arrow_downward</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Footer with undo button */}
      <footer className="pb-12 pt-6 px-6 flex justify-center gap-6">
        <button className="flex flex-col items-center gap-2 group">
          <div className="w-14 h-14 rounded-full bg-white dark:bg-white/5 shadow-sm border border-zinc-100 dark:border-white/10 flex items-center justify-center group-hover:bg-zinc-50 dark:group-hover:bg-white/10 group-active:scale-95 transition-all">
            <span className="material-symbols-outlined text-zinc-700 dark:text-zinc-300">undo</span>
          </div>
          <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Undo</span>
        </button>
      </footer>
    </div>
  )
}

export default GameScreen
