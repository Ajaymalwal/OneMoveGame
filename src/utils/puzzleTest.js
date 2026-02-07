/**
 * Quick test to verify puzzle generation and validation
 * Run in browser console: import('./src/utils/gameLogic.js').then(m => m.testPuzzleGeneration())
 */

import { generatePuzzle, validatePuzzle, countWinningMoves } from './gameLogic'

export const testPuzzleGeneration = () => {
  console.clear()
  console.log('🧪 PUZZLE GENERATION TEST\n')
  
  const levels = [1, 2, 3, 5, 10]
  
  levels.forEach(level => {
    console.log(`\n📍 Testing Level ${level}:`)
    
    const puzzle = generatePuzzle(level)
    const validation = validatePuzzle(puzzle.grid, puzzle.target)
    const moves = countWinningMoves(puzzle.grid, puzzle.target)
    
    console.table({
      'Level': level,
      'Target': puzzle.target,
      'Valid': validation.valid ? '✓' : '✗',
      'Solutions': moves.count,
      'Solution': validation.solution ? `${validation.solution.type} ${validation.solution.index} ${validation.solution.direction}` : 'N/A'
    })
    
    if (!validation.valid) {
      console.error('❌ INVALID PUZZLE!', validation.reason)
    } else {
      console.log('✅ Valid puzzle generated')
    }
  })
  
  console.log('\n\n✅ TEST COMPLETE')
}

export const testCurrentPuzzle = (grid, target) => {
  console.clear()
  console.log('🧪 CURRENT PUZZLE ANALYSIS\n')
  
  const validation = validatePuzzle(grid, target)
  const moves = countWinningMoves(grid, target)
  
  console.log('Grid:')
  grid.forEach(row => console.log(row.join(' | ')))
  
  console.log('\n📊 Analysis:')
  console.table({
    'Target': target,
    'Valid': validation.valid ? '✓' : '✗',
    'Solutions Found': moves.count,
    'Already Solved': validation.reason?.includes('already solved') ? 'Yes' : 'No'
  })
  
  if (moves.winningMoves.length > 0) {
    console.log('\n🎯 Winning Moves:')
    moves.winningMoves.forEach((move, idx) => {
      console.log(`  ${idx + 1}. ${move.type === 'row' ? '→ Row' : '↕ Col'} ${move.index} ${move.direction.toUpperCase()}`)
    })
  }
  
  console.log('\n📈 Row Sums:')
  grid.forEach((row, idx) => {
    const sum = row.reduce((a, b) => a + b, 0)
    console.log(`  Row ${idx}: ${sum}${sum === target ? ' ✓' : ''}`)
  })
  
  console.log('\n📈 Column Sums:')
  for (let col = 0; col < 4; col++) {
    const sum = grid.reduce((total, row) => total + row[col], 0)
    console.log(`  Col ${col}: ${sum}${sum === target ? ' ✓' : ''}`)
  }
}
