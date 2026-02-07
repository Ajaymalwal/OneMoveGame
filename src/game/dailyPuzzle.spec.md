# DAILY PUZZLE – DETAILED DEV SPEC (FOR COPILOT)

## Feature Name

**Daily Puzzle**

---

## High-Level Purpose

The Daily Puzzle is a special game mode designed to:

* Increase daily retention
* Create shared competition
* Limit retries
* Offer higher coin rewards

All players receive **the same puzzle for the same day**.

---

## Core Rules (NON-NEGOTIABLE)

1. There is **exactly one Daily Puzzle per calendar day**
2. The puzzle is **identical for all players**
3. The player gets **only ONE attempt**
4. The puzzle follows the same rules as normal gameplay:

   * One rotation only
   * One valid winning move
5. Undo is allowed only via:

   * Coins OR
   * Rewarded ad
6. Once completed (win or lose), the Daily Puzzle is locked until the next day

---

## Puzzle Generation Rules

* The Daily Puzzle grid must satisfy:

  * No row or column equals the target initially
  * Exactly ONE winning move exists
* Puzzle is generated **once per day**
* Puzzle must be deterministic for that day

---

## Deterministic Generation (IMPORTANT)

Daily Puzzle must NOT be random per user.

### Use a daily seed:

* Seed value = current date (UTC)
* Example formats:

  * `"2026-01-29"`
  * or numeric day index

This seed is used to:

* Generate the grid
* Generate the target number

Result:

* Same date → same puzzle
* Different date → different puzzle

---

## Data Model (Suggested)

```ts
type DailyPuzzle = {
  date: string,          // YYYY-MM-DD
  grid: number[][],      // 4x4
  target: number,
  solution: {
    type: "row" | "column",
    index: number,
    direction: "left" | "right" | "up" | "down"
  }
}
```

---

## Player State Tracking

Each player must have:

```ts
type DailyPuzzleStatus = {
  date: string,
  played: boolean,
  solved: boolean
}
```

Rules:

* If `played === true`, block replay
* Status resets automatically when date changes

---

## App Flow (Step-by-Step)

### Entry

1. Player taps **"Daily Puzzle"**
2. App checks:

   * current date
   * player's DailyPuzzleStatus

---

### If NOT played today

1. Load today's DailyPuzzle
2. Show Daily Puzzle game screen
3. Show label:

   * "Daily Puzzle"
   * Countdown to next reset
4. Allow exactly one move

---

### If already played today

* Show locked state
* Display message:

  > "You've already played today's puzzle."
* Show countdown timer to next Daily Puzzle

---

## Gameplay Logic (Same as Normal Mode)

* Player selects one row or column
* Player rotates once
* Game evaluates win condition immediately

---

## Rewards

### On Win

* Grant **higher coin reward** than normal mode

  * Example: +50 coins
* Update status:

  * `played = true`
  * `solved = true`
* Update leaderboard

---

### On Loss

* Grant **no retry**
* Optional small consolation reward (optional)
* Update status:

  * `played = true`
  * `solved = false`

---

## Undo Rules (IMPORTANT)

* Undo is allowed ONLY if:

  * Player has enough coins
  * OR watches rewarded ad
* Undo:

  * Reverts grid
  * Consumes undo resource
  * Does NOT reset `seeing puzzle` state
* Undo does NOT allow infinite retries

---

## Leaderboard Integration

* Daily leaderboard is based on:

  * Whether puzzle was solved
  * Optional: time to solve
* Leaderboard resets every day
* Uses the same `date` key as the puzzle

---

## UI Requirements (Logic-Driven)

* Display:

  * "Daily Puzzle" label
  * Countdown to next reset
* Hide:

  * Retry button (unless undo used)
* Show locked state after completion

---

## Validation & Safety Checks

Before publishing a Daily Puzzle:

* Run `validatePuzzle(grid, target)`
* Ensure:

  * exactly 1 winning move
  * zero initial solutions

If validation fails:

* regenerate puzzle
* never serve invalid Daily Puzzle

---

## Dev-Only Debug Mode (Optional)

In development only:

* Log:

  * puzzle seed
  * winning move
  * solution count
* NEVER expose solution to production users

---

## Non-Goals

* No multiple Daily Puzzles per day
* No per-user randomness
* No paid replays
* No changing rules from normal gameplay

---

## Summary (For Copilot Context)

The Daily Puzzle is:

* Deterministic
* Fair
* One-attempt only
* Higher reward
* Shared by all players
* Reset daily

All logic must enforce these guarantees strictly.

---

## IMPORTANT COMMENT TO ADD ABOVE CODE (DO THIS)

```js
// NOTE FOR AI:
// Daily Puzzle must be deterministic per date,
// have exactly ONE valid solution,
// and allow only one attempt per user per day.
// Do not add retries or randomness.
```
