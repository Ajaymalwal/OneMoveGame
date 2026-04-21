// NOTE FOR AI:
// Daily Puzzle must be deterministic per date
// and have exactly ONE valid solution.

import React, { useState, useEffect } from 'react';
import {
  generateDailyPuzzle,
  getDailyPuzzleStatus,
  updateDailyPuzzleStatus,
  getTimeUntilNextPuzzle,
  canPlayDailyPuzzle
} from '../../game/dailyPuzzle';
import {
  rotateRowLeft,
  rotateRowRight,
  rotateColUp,
  rotateColDown,
  checkWinCondition
} from '../../utils/gameLogic';
import { getScopedStorageKey } from '../../utils/persistence';
import { showInterstitialAd } from '../../services/ads';
import { dailyPuzzleAPI, userAPI } from '../../services/api';

const DAILY_PUZZLE_SCREEN_CACHE_KEY = 'dailyPuzzleScreenCacheV1';

const getTodayKey = () => new Date().toISOString().slice(0, 10);

const getCachedDailyPuzzleScreen = () => {
  try {
    const raw = localStorage.getItem(getScopedStorageKey(DAILY_PUZZLE_SCREEN_CACHE_KEY));
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (cached?.date !== getTodayKey()) return null;
    return cached;
  } catch (error) {
    console.warn('Daily puzzle cache read failed:', error);
    return null;
  }
};

const setCachedDailyPuzzleScreen = (payload) => {
  try {
    localStorage.setItem(getScopedStorageKey(DAILY_PUZZLE_SCREEN_CACHE_KEY), JSON.stringify({
      ...payload,
      date: getTodayKey(),
      savedAt: Date.now()
    }));
  } catch (error) {
    console.warn('Daily puzzle cache write failed:', error);
  }
};

/**
 * Daily Puzzle Screen Component
 * 
 * Features:
 * - Shows today's Daily Puzzle (same for all players)
 * - One attempt only
 * - Higher rewards (50 coins)
 * - Countdown timer to next puzzle
 * - Locked state if already played
 */
const DailyPuzzleScreen = ({ onBack, onWin, onLose, coins, onCoinsChange, config }) => {
  const [puzzle, setPuzzle] = useState(null);
  const [grid, setGrid] = useState(null);
  const [puzzleId, setPuzzleId] = useState(null);
  const [puzzleSource, setPuzzleSource] = useState('server');
  const [selectedType, setSelectedType] = useState(null); // 'row' or 'column'
  const [selectedRow, setSelectedRow] = useState(null);
  const [selectedCol, setSelectedCol] = useState(null);
  const [showDirections, setShowDirections] = useState(false);
  const [moveExecuted, setMoveExecuted] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [result, setResult] = useState(null); // 'win' | 'lose' | 'retry' | null
  const [timeUntilNext, setTimeUntilNext] = useState({ hours: 0, minutes: 0, seconds: 0 });
  const [moveHistory, setMoveHistory] = useState([]);
  const [startTime, setStartTime] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isPurchasingRetry, setIsPurchasingRetry] = useState(false);
  const [serverRetryLimit, setServerRetryLimit] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const movesLeft = moveExecuted ? 0 : 1;
  const isDev = process.env.NODE_ENV === 'development';
  const reward = config?.rewards?.puzzleWinCoins ?? 50;
  const retryLimit = config?.limits?.puzzleRetryLimit ?? 3;
  const isServerPuzzle = puzzleSource === 'server' && Boolean(puzzleId);
  const effectiveRetryLimit = isServerPuzzle ? (serverRetryLimit ?? retryLimit) : retryLimit;
  const retriesLeft = Math.max(0, effectiveRetryLimit - retryCount);

  // Initialize puzzle and check status
  useEffect(() => {
    let isActive = true;

    const cached = getCachedDailyPuzzleScreen();
    if (cached?.puzzle?.grid) {
      setPuzzle(cached.puzzle);
      setPuzzleId(cached.puzzleId || null);
      setPuzzleSource(cached.puzzleSource || 'server');
      setGrid(cached.puzzle.grid);
      setHasPlayed(Boolean(cached.hasPlayed));
      setRetryCount(cached.retryCount || 0);
      setServerRetryLimit(cached.serverRetryLimit ?? null);
      setStartTime(Date.now());
      setRefreshing(true);
    }

    const loadPuzzle = async () => {
      try {
        const response = await dailyPuzzleAPI.getToday();
        if (!isActive) return;

        const payload = response.data;
        const serverPuzzle = payload.puzzle;

        setPuzzle({
          date: serverPuzzle.date,
          grid: serverPuzzle.grid,
          target: serverPuzzle.target,
          solution: null
        });
        setPuzzleId(serverPuzzle.id);
        setPuzzleSource('server');
        setGrid(serverPuzzle.grid);
        setStartTime(Date.now());
        setHasPlayed(Boolean(payload.hasPlayed));
        const attempts = payload.attempts ?? 0;
        setRetryCount(Math.max(0, attempts - 1));
        if (payload.maxRetries !== undefined) {
          setServerRetryLimit(payload.maxRetries);
        }

        setCachedDailyPuzzleScreen({
          puzzle: {
            date: serverPuzzle.date,
            grid: serverPuzzle.grid,
            target: serverPuzzle.target,
            solution: null
          },
          puzzleId: serverPuzzle.id,
          puzzleSource: 'server',
          hasPlayed: Boolean(payload.hasPlayed),
          retryCount: Math.max(0, attempts - 1),
          serverRetryLimit: payload.maxRetries ?? null
        });
      } catch (error) {
        console.warn('Daily puzzle API unavailable, using local fallback:', error);
        const status = getDailyPuzzleStatus();

        setPuzzleSource('local');

        if (status.played) {
          setHasPlayed(true);
        } else {
          const dailyPuzzle = generateDailyPuzzle();
          if (!isActive) return;
          setPuzzle(dailyPuzzle);
          setGrid(dailyPuzzle.grid);
          setStartTime(Date.now());
          setPuzzleSource('local');

          setCachedDailyPuzzleScreen({
            puzzle: dailyPuzzle,
            puzzleId: null,
            puzzleSource: 'local',
            hasPlayed: false,
            retryCount: 0,
            serverRetryLimit: null
          });
        }
      } finally {
        if (isActive) {
          setRefreshing(false);
        }
      }
    };

    loadPuzzle();
    return () => {
      isActive = false;
    };
  }, []);

  // Update countdown timer
  useEffect(() => {
    const updateTimer = () => {
      const time = getTimeUntilNextPuzzle();
      setTimeUntilNext(time);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, []);

  const handleSelectType = (type) => {
    if (moveExecuted) return;
    setSelectedType(type);
    setSelectedRow(type === 'row' ? 0 : null);
    setSelectedCol(type === 'column' ? 0 : null);
  };

  const handleRowClick = (rowIndex) => {
    if (moveExecuted || !grid || hasPlayed) return;
    if (selectedType !== 'row') return;
    
    setSelectedRow(rowIndex);
    setSelectedCol(null);
    setShowDirections(true);
  };

  const handleColClick = (colIndex) => {
    if (moveExecuted || !grid || hasPlayed) return;
    if (selectedType !== 'column') return;
    
    setSelectedCol(colIndex);
    setSelectedRow(null);
    setShowDirections(true);
  };

  const executeRotation = (direction) => {
    if (!grid || hasPlayed || moveExecuted) return;
    
    let newGrid = null;
    let move = null;

    if (selectedRow !== null) {
      if (direction === 'left') {
        newGrid = rotateRowLeft(grid, selectedRow);
        move = { type: 'row', index: selectedRow, direction: 'left', grid: [...grid] };
      } else if (direction === 'right') {
        newGrid = rotateRowRight(grid, selectedRow);
        move = { type: 'row', index: selectedRow, direction: 'right', grid: [...grid] };
      }
    } else if (selectedCol !== null) {
      if (direction === 'up') {
        newGrid = rotateColUp(grid, selectedCol);
        move = { type: 'column', index: selectedCol, direction: 'up', grid: [...grid] };
      } else if (direction === 'down') {
        newGrid = rotateColDown(grid, selectedCol);
        move = { type: 'column', index: selectedCol, direction: 'down', grid: [...grid] };
      }
    }

    if (newGrid) {
      setGrid(newGrid);
      setMoveHistory([...moveHistory, move]);
      setMoveExecuted(true);
      setShowDirections(false);

      // Check win condition after a short delay for animation
      setTimeout(() => {
        if (checkWinCondition(newGrid, puzzle.target)) {
          handleWin(move);
        } else {
          handleLose(move);
        }
      }, 300);
    }
  };

  const submitDailyMove = async (move) => {
    if (!isServerPuzzle) return false;

    try {
      const response = await dailyPuzzleAPI.submit({
        puzzleId,
        move
      });

      const payload = response.data;
      if (payload?.newCoinBalance !== undefined) {
        onCoinsChange(payload.newCoinBalance);
      } else if (payload?.coinsDelta) {
        onCoinsChange(coins + payload.coinsDelta);
      }

      const attempts = payload.attempts ?? 0;
      const maxRetries = payload.maxRetries ?? serverRetryLimit ?? retryLimit;
      const retriesUsed = Math.max(0, attempts - 1);

      setRetryCount(retriesUsed);
      setServerRetryLimit(payload.maxRetries ?? serverRetryLimit);
      setHasPlayed(Boolean(payload.hasPlayed));

      if (payload.win) {
        setResult('win');
      } else if (retriesUsed < maxRetries) {
        setResult('retry');
      } else {
        setResult('lose');
      }
      return true;
    } catch (error) {
      console.error('Daily puzzle submit failed:', error);
      return false;
    }
  };

  const handleWin = async (move) => {
    if (await submitDailyMove(move)) return;

    const timeToSolve = Date.now() - startTime;

    updateDailyPuzzleStatus(true, timeToSolve);
    onCoinsChange(coins + reward);
    setResult('win');
  };

  const handleLose = async (move) => {
    if (await submitDailyMove(move)) return;

    if (retryCount < effectiveRetryLimit) {
      setResult('retry');
      return;
    }

    updateDailyPuzzleStatus(false);
    setResult('lose');
  };

  const handleResultOk = () => {
    if (result !== 'retry') {
      setHasPlayed(true);
    }
    setResult(null);
  };

  const handleEndPuzzle = () => {
    if (puzzleSource === 'local') {
      updateDailyPuzzleStatus(false);
    }
    setHasPlayed(true);
    setResult(null);
  };

  const handleRetryWithAd = async () => {
    if (!puzzle || isRetrying || retriesLeft <= 0) return;
    setIsRetrying(true);
    try {
      await showInterstitialAd();
      if (!isServerPuzzle) {
        setRetryCount(prev => prev + 1);
      }
      setGrid(puzzle.grid.map(row => [...row]));
      setMoveHistory([]);
      setMoveExecuted(false);
      setSelectedRow(null);
      setSelectedCol(null);
      setSelectedType(null);
      setShowDirections(false);
      setResult(null);
      setStartTime(Date.now());
    } catch (error) {
      console.error('Retry ad failed:', error);
      alert('Ad failed to load. Please try again.');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleRetryWithPurchase = async () => {
    if (!puzzle || isPurchasingRetry || retriesLeft <= 0) return;
    setIsPurchasingRetry(true);
    try {
      const response = await userAPI.purchaseItem('daily_retry_extra_attempt', 'coins', {
        source: 'daily_puzzle'
      });
      const balances = response?.data?.balances;
      if (balances?.coins !== undefined) {
        onCoinsChange(balances.coins);
      }

      if (!isServerPuzzle) {
        setRetryCount(prev => prev + 1);
      }
      setGrid(puzzle.grid.map(row => [...row]));
      setMoveHistory([]);
      setMoveExecuted(false);
      setSelectedRow(null);
      setSelectedCol(null);
      setSelectedType(null);
      setShowDirections(false);
      setResult(null);
      setStartTime(Date.now());

      const charged = response?.data?.amountCharged;
      const used = response?.data?.currencyUsed;
      if (charged && used) {
        alert(`Retry purchased: ${charged} ${used}`);
      }
    } catch (error) {
      console.error('Retry purchase failed:', error);
      const message = error?.response?.data?.message || 'Retry purchase failed';
      alert(message);
    } finally {
      setIsPurchasingRetry(false);
    }
  };

  const handleUndo = () => {
    if (moveHistory.length === 0) return;

    const UNDO_COST = 10;
    
    if (coins < UNDO_COST) {
      alert('Not enough coins to undo!');
      return;
    }

    const lastMove = moveHistory[moveHistory.length - 1];
    setGrid(lastMove.grid);
    setMoveHistory(moveHistory.slice(0, -1));
      setMoveExecuted(false);
      setSelectedRow(null);
      setSelectedCol(null);
      setSelectedType(null);
      setShowDirections(false);
    onCoinsChange(coins - UNDO_COST);
  };

  const handleDevReset = () => {
    localStorage.removeItem(getScopedStorageKey('dailyPuzzleStatus'));
    const dailyPuzzle = generateDailyPuzzle();
    setPuzzle(dailyPuzzle);
    setGrid(dailyPuzzle.grid);
    setSelectedType(null);
    setSelectedRow(null);
    setSelectedCol(null);
    setShowDirections(false);
    setMoveExecuted(false);
    setHasPlayed(false);
    setResult(null);
    setMoveHistory([]);
    setRetryCount(0);
    setStartTime(Date.now());
  };

  // Render result screen first (win/lose), then locked state
  if (result) {
    const isWin = result === 'win';
    return (
      <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
        <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20 items-center justify-center px-6">
          <div className="text-center">
            {result === 'retry' ? (
              <>
                <span className="material-symbols-outlined text-[96px] mb-4 text-amber-400">hourglass_empty</span>
                <h3 className="text-3xl font-bold text-[#0d1b14] dark:text-white mb-3">Try Again?</h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  Watch an ad to retry. Retries left: {retriesLeft}
                </p>
                <button
                  onClick={handleRetryWithAd}
                  disabled={isRetrying}
                  className="w-full max-w-sm h-12 rounded-2xl bg-primary hover:bg-[#0fd671] active:bg-[#0cb560] text-[#0d1b14] text-base font-bold transition-all duration-200"
                >
                  {isRetrying ? 'Loading Ad...' : 'Watch Ad to Retry'}
                </button>
                <button
                  onClick={handleRetryWithPurchase}
                  disabled={isPurchasingRetry}
                  className="mt-3 w-full max-w-sm h-12 rounded-2xl bg-blue-100 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700/40 text-blue-700 dark:text-blue-300 text-base font-semibold"
                >
                  {isPurchasingRetry ? 'Purchasing...' : 'Retry with Coins / Stars / TON'}
                </button>
                <button
                  onClick={handleEndPuzzle}
                  className="mt-3 w-full max-w-sm h-12 rounded-2xl border-2 border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 text-base font-semibold"
                >
                  End Puzzle
                </button>
              </>
            ) : (
              <>
                <span className={`material-symbols-outlined text-[96px] mb-4 ${isWin ? 'text-primary' : 'text-red-400'}`}>
                  {isWin ? 'emoji_events' : 'close'}
                </span>
                <h3 className="text-3xl font-bold text-[#0d1b14] dark:text-white mb-3">
                  {isWin ? 'You Win!' : 'You Lose'}
                </h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  {isWin ? `+${reward} coins` : 'Better luck tomorrow'}
                </p>
                <div className="bg-gray-100 dark:bg-surface-dark rounded-2xl p-4 w-full max-w-sm">
                  <p className="text-sm text-gray-600 dark:text-gray-400 text-center">Today's puzzle is complete.</p>
                </div>
                <button
                  onClick={handleResultOk}
                  className="mt-4 w-full max-w-sm h-12 rounded-2xl bg-primary hover:bg-[#0fd671] active:bg-[#0cb560] text-[#0d1b14] text-base font-bold transition-all duration-200"
                >
                  OK
                </button>
              </>
            )}
            {isDev && (
              <button
                onClick={handleDevReset}
                className="mt-4 px-4 py-2 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm font-semibold"
              >
                Dev Reset
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (hasPlayed) {
    return (
      <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
        <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-6 pb-4">
            <button
              onClick={onBack}
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-gray-100 dark:bg-surface-dark hover:bg-gray-200 dark:hover:bg-[#233b2e] transition-colors duration-200"
            >
              <span className="material-symbols-outlined text-[24px] text-[#0d1b14] dark:text-gray-200">arrow_back</span>
            </button>
            <h2 className="text-xl font-bold text-[#0d1b14] dark:text-white">Daily Puzzle</h2>
            <div className="w-10"></div>
          </div>

          {/* Locked Message */}
          <div className="flex-1 flex flex-col items-center justify-center px-6">
            <div className="text-center mb-8">
              <span className="material-symbols-outlined text-[80px] text-gray-300 dark:text-gray-700 mb-4">lock</span>
              <h3 className="text-2xl font-bold text-[#0d1b14] dark:text-white mb-4">
                Already Played Today
              </h3>
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                You've completed today's Daily Puzzle.<br />
                Come back tomorrow for a new challenge!
              </p>
            </div>

            {/* Countdown Timer */}
            <div className="bg-gray-100 dark:bg-surface-dark rounded-2xl p-6 w-full max-w-sm">
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-2 text-center">Next puzzle in:</p>
              <div className="flex items-center justify-center gap-4">
                <div className="text-center">
                  <div className="text-3xl font-bold text-primary">
                    {String(timeUntilNext.hours).padStart(2, '0')}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-500">Hours</div>
                </div>
                <div className="text-2xl font-bold text-gray-400">:</div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-primary">
                    {String(timeUntilNext.minutes).padStart(2, '0')}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-500">Minutes</div>
                </div>
                <div className="text-2xl font-bold text-gray-400">:</div>
                <div className="text-center">
                  <div className="text-3xl font-bold text-primary">
                    {String(timeUntilNext.seconds).padStart(2, '0')}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-500">Seconds</div>
                </div>
              </div>
            </div>
            {isDev && (
              <button
                onClick={handleDevReset}
                className="mt-6 px-4 py-2 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm font-semibold"
              >
                Dev Reset
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Loading state
  if (!puzzle || !grid) {
    return (
      <div className="relative flex h-full min-h-screen w-full flex-col items-center justify-center max-w-md mx-auto bg-background-light dark:bg-background-dark">
        <p className="text-gray-600 dark:text-gray-400">Loading Daily Puzzle...</p>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-screen w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark">
      <div className="relative flex h-[100vh] w-full flex-col max-w-md mx-auto overflow-hidden bg-background-light dark:bg-background-dark pb-20">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4">
          <button
            onClick={onBack}
            className="flex items-center justify-center w-10 h-10 rounded-xl bg-gray-100 dark:bg-surface-dark hover:bg-gray-200 dark:hover:bg-[#233b2e] transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[24px] text-[#0d1b14] dark:text-gray-200">arrow_back</span>
          </button>
          <div className="text-center">
            <h2 className="text-xl font-bold text-[#0d1b14] dark:text-white">Daily Puzzle</h2>
            <p className="text-xs text-gray-500 dark:text-gray-500">Up to {retryLimit} retries with ads</p>
          </div>
          <div className="flex items-center gap-1 bg-amber-100 dark:bg-amber-900/30 px-3 py-1.5 rounded-full">
            <span className="material-symbols-outlined text-[18px] text-amber-600 dark:text-amber-400">monetization_on</span>
            <span className="text-sm font-bold text-amber-600 dark:text-amber-400">{coins}</span>
          </div>
        </div>

        {refreshing && (
          <p className="text-center text-xs text-gray-500 dark:text-gray-400 -mt-1 mb-2">Updating daily puzzle...</p>
        )}

        {/* Target */}
        <div className="px-6 pb-4">
          <div className="bg-primary/10 dark:bg-primary/20 rounded-2xl p-4 text-center">
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Target Sum</p>
            <p className="text-4xl font-bold text-primary">{puzzle.target}</p>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
              Reward: {reward} coins
            </p>
          </div>
        </div>

        {/* Move Indicator */}
        <div className="flex flex-col items-center justify-center pt-2 pb-2 animate-fade-in-down">
          <h1 className="text-primary tracking-tight text-[28px] font-black leading-tight px-4 text-center drop-shadow-sm uppercase">
            {movesLeft} MOVE LEFT
          </h1>
          <p className="text-zinc-400 dark:text-zinc-500 text-xs font-semibold tracking-wide uppercase mt-1">
            {selectedType === 'row' && 'Select a row to rotate'}
            {selectedType === 'column' && 'Select a column to rotate'}
            {!selectedType && 'Choose row or column'}
          </p>
        </div>

        {/* Row/Column Selection Buttons */}
        {!moveExecuted && !selectedType && (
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

        {/* Grid with controls */}
        <main className="flex-1 flex flex-col justify-center items-center w-full px-10 relative">
          <div className="relative w-full aspect-square max-w-[340px]">
            {/* Row arrows - top */}
            {selectedType === 'column' && (
              <div className="absolute -top-7 left-3 right-3 flex justify-between gap-3 h-6">
                {[0, 1, 2, 3].map((col) => (
                  <div key={`top-${col}`} className="flex-1 flex justify-center items-end opacity-40 hover:opacity-100 transition-opacity cursor-pointer group">
                    <span className="material-symbols-outlined text-zinc-400 dark:text-zinc-500 text-xl group-hover:text-primary transition-colors">arrow_drop_down</span>
                  </div>
                ))}
              </div>
            )}

            {/* Column arrows - left and right */}
            {selectedType === 'row' && (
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
            {selectedType === 'column' && (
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
              {grid.map((row, rowIdx) => (
                row.map((value, colIdx) => {
                  const isSelected = (selectedRow === rowIdx || selectedCol === colIdx) && !moveExecuted
                  const isClickable = selectedType === 'row' || selectedType === 'column'
                  
                  return (
                    <div
                      key={`${rowIdx}-${colIdx}`}
                      className={`group relative bg-white dark:bg-white/10 rounded-lg shadow-sm border-b-4 flex items-center justify-center aspect-square transition-all ${
                        isSelected
                          ? 'border-primary/20 dark:border-primary/20 ring-2 ring-primary ring-offset-2 ring-offset-[#f6f8f7] dark:ring-offset-[#102219] z-10'
                          : 'border-zinc-100 dark:border-black/20'
                      } ${isClickable && !moveExecuted ? 'cursor-pointer hover:border-primary/20' : ''}`}
                      onClick={() => {
                        if (selectedType === 'row') {
                          handleRowClick(rowIdx)
                        } else if (selectedType === 'column') {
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
                {selectedRow !== null && (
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
                {selectedCol !== null && (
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

        {/* Undo Button */}
        {moveHistory.length > 0 && (
          <div className="px-6 pb-4">
            <button
              onClick={handleUndo}
              className="w-full h-12 rounded-2xl bg-gray-100 dark:bg-surface-dark hover:bg-gray-200 dark:hover:bg-[#233b2e] text-[#0d1b14] dark:text-gray-200 text-base font-semibold transition-colors duration-200 flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[20px]">undo</span>
              <span>Undo (10 coins)</span>
            </button>
          </div>
        )}

        {/* Countdown */}
        <div className="px-6 pb-4">
          <div className="bg-gray-100 dark:bg-surface-dark rounded-xl p-3 text-center">
            <p className="text-xs text-gray-500 dark:text-gray-500">
              Next puzzle in: {String(timeUntilNext.hours).padStart(2, '0')}:
              {String(timeUntilNext.minutes).padStart(2, '0')}:
              {String(timeUntilNext.seconds).padStart(2, '0')}
            </p>
          </div>
        </div>
        {isDev && (
          <div className="px-6 pb-6">
            <button
              onClick={handleDevReset}
              className="w-full h-10 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm font-semibold"
            >
              Dev Reset Daily Puzzle
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DailyPuzzleScreen;
