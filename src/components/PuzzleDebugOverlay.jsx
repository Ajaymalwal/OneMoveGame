import React, { useState } from 'react'
import { getPuzzleDebugInfo, countWinningMoves } from '../utils/gameLogic'

const PuzzleDebugOverlay = ({ grid, target, level }) => {
  const [isOpen, setIsOpen] = useState(false)

  // Only show in development
  if (process.env.NODE_ENV !== 'development') {
    return null
  }

  const debugInfo = getPuzzleDebugInfo(grid, target, level)
  const allMoves = countWinningMoves(grid, target)

  // Format grid for display
  const gridDisplay = grid.map(row => row.join(' | ')).join('\n')

  return (
    <>
      {/* Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-4 right-4 z-40 w-10 h-10 rounded-full bg-red-500/80 hover:bg-red-600 text-white text-xs font-bold flex items-center justify-center shadow-lg"
        title="Toggle debug info (dev only)"
      >
        D
      </button>

      {/* Debug Panel */}
      {isOpen && (
        <div className="fixed bottom-16 right-4 z-40 w-96 bg-slate-900 text-slate-100 rounded-lg p-4 shadow-2xl border border-red-500/30 text-xs font-mono max-h-screen overflow-y-auto">
          <div className="space-y-3">
            {/* Header */}
            <div className="border-b border-red-500/20 pb-2">
              <h3 className="font-bold text-red-400 mb-2">PUZZLE DEBUG INFO</h3>
              <div className="space-y-1">
                <div>Level: <span className="text-yellow-400">{debugInfo.level}</span></div>
                <div>Target: <span className="text-yellow-400">{debugInfo.target}</span></div>
                <div>Valid: <span className={debugInfo.valid ? 'text-green-400' : 'text-red-400'}>
                  {debugInfo.valid ? '✓ YES' : '✗ NO'}
                </span></div>
                <div>Solutions: <span className={debugInfo.movesFound === 1 ? 'text-green-400' : 'text-red-400'}>
                  {debugInfo.movesFound}
                </span></div>
              </div>
            </div>

            {/* Reason */}
            {debugInfo.reason && (
              <div className="border-b border-red-500/20 pb-2">
                <div className="text-red-400 font-bold mb-1">Reason:</div>
                <div className="text-slate-300 break-words">{debugInfo.reason}</div>
              </div>
            )}

            {/* Winning Move */}
            {debugInfo.solution && (
              <div className="border-b border-red-500/20 pb-2">
                <div className="text-green-400 font-bold mb-1">✅ Winning Move:</div>
                <div className="text-slate-300">
                  {debugInfo.solution.type === 'row' ? '→ Row' : '↕ Column'} {debugInfo.solution.index + 1} {' '}
                  <span className="text-green-400">{debugInfo.solution.direction.toUpperCase()}</span>
                </div>
              </div>
            )}

            {/* All Solutions */}
            {debugInfo.allMoves && debugInfo.allMoves.length > 0 && (
              <div className="border-b border-red-500/20 pb-2">
                <div className="text-slate-400 font-bold mb-1">All {debugInfo.allMoves.length} Solution(s):</div>
                <div className="space-y-1">
                  {debugInfo.allMoves.map((move, idx) => (
                    <div key={idx} className="text-slate-300">
                      {idx + 1}. {move.type === 'row' ? '→ Row' : '↕ Col'} {move.index + 1} {move.direction.toUpperCase()}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Grid Display */}
            <div className="border-b border-red-500/20 pb-2">
              <div className="text-slate-400 font-bold mb-1">Current Grid:</div>
              <div className="bg-slate-800 p-2 rounded text-slate-300 whitespace-pre font-mono text-xs leading-tight">
                {gridDisplay}
              </div>
            </div>

            {/* Row Sums */}
            <div className="border-b border-red-500/20 pb-2">
              <div className="text-slate-400 font-bold mb-1">Row Sums:</div>
              <div className="space-y-1">
                {grid.map((row, idx) => {
                  const sum = row.reduce((a, b) => a + b, 0)
                  const isWinning = sum === target
                  return (
                    <div key={idx} className={`text-slate-300 ${isWinning ? 'text-green-400 font-bold' : ''}`}>
                      Row {idx}: {sum} {isWinning ? '✓' : ''}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Column Sums */}
            <div className="pb-2">
              <div className="text-slate-400 font-bold mb-1">Column Sums:</div>
              <div className="space-y-1">
                {[0, 1, 2, 3].map((colIdx) => {
                  const sum = grid.reduce((total, row) => total + row[colIdx], 0)
                  const isWinning = sum === target
                  return (
                    <div key={colIdx} className={`text-slate-300 ${isWinning ? 'text-green-400 font-bold' : ''}`}>
                      Col {colIdx}: {sum} {isWinning ? '✓' : ''}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="text-slate-500 text-xs border-t border-red-500/20 pt-2">
              Dev overlay only • Not in production
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default PuzzleDebugOverlay
