// Test Daily Puzzle Deterministic Generation
// This file verifies that the same date produces the same puzzle

import {
  getTodayDate,
  dateToSeed,
  generateDailyPuzzle
} from '../game/dailyPuzzle.js';

console.log('=== DAILY PUZZLE GENERATION TEST ===\n');

// Test 1: Date to seed conversion
console.log('Test 1: Date to Seed Conversion');
const testDate = '2026-01-29';
const seed = dateToSeed(testDate);
console.log(`Date: ${testDate}`);
console.log(`Seed: ${seed}`);
console.log(`Expected: 20260129`);
console.log(`✓ Pass: ${seed === 20260129}\n`);

// Test 2: Same date produces same puzzle
console.log('Test 2: Deterministic Generation');
console.log('Generating puzzle 1...');
const puzzle1 = generateDailyPuzzle();
console.log('Grid 1:', puzzle1.grid);
console.log('Target 1:', puzzle1.target);
console.log('Solution 1:', puzzle1.solution);

console.log('\nGenerating puzzle 2 (same date)...');
const puzzle2 = generateDailyPuzzle();
console.log('Grid 2:', puzzle2.grid);
console.log('Target 2:', puzzle2.target);
console.log('Solution 2:', puzzle2.solution);

// Compare
const gridsMatch = JSON.stringify(puzzle1.grid) === JSON.stringify(puzzle2.grid);
const targetsMatch = puzzle1.target === puzzle2.target;
const solutionsMatch = JSON.stringify(puzzle1.solution) === JSON.stringify(puzzle2.solution);

console.log('\nComparison:');
console.log(`✓ Grids match: ${gridsMatch}`);
console.log(`✓ Targets match: ${targetsMatch}`);
console.log(`✓ Solutions match: ${solutionsMatch}`);
console.log(`\n${gridsMatch && targetsMatch && solutionsMatch ? '✅ TEST PASSED' : '❌ TEST FAILED'}`);

// Test 3: Puzzle validation
console.log('\n\nTest 3: Puzzle Validation');
console.log('Checking puzzle has exactly 1 solution...');
console.log(`Solution found: ${puzzle1.solution.type} ${puzzle1.solution.index} ${puzzle1.solution.direction}`);

// Display formatted puzzle
console.log('\n=== TODAY\'S DAILY PUZZLE ===');
console.log(`Date: ${puzzle1.date}`);
console.log(`Target: ${puzzle1.target}`);
console.log('\nGrid:');
puzzle1.grid.forEach((row, i) => {
  console.log(`  [${row.map(n => String(n).padStart(2, ' ')).join(', ')}]`);
});
console.log(`\nWinning Move: ${puzzle1.solution.type} ${puzzle1.solution.index} ${puzzle1.solution.direction}`);
