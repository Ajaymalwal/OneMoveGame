# Store & Monetization Implementation Checklist

Target: build a multi-currency store and spending system (coins, stars, TON, ad alternatives) that increases active coin burn while keeping gameplay fair.

## 1. Product Scope (Lock First)
- [ ] Confirm economy goals: increase coin burn, boost ad views, and add stars/TON fallback payments.
- [ ] Finalize sink list for MVP:
- [ ] Daily puzzle retry purchase.
- [ ] Main game show solution purchase.
- [ ] Main game hint tiers.
- [ ] Store items: tickets, 2x coin boosts.
- [ ] Approve payment priority rule: `coins -> stars -> ton`.
- [ ] Approve ad fallback rule for allowed items.
- [ ] Approve daily caps and escalation behavior per item.

## 2. Economy Config Objects
- [ ] Add `economy` object in gameplay config response.
- [ ] Add currency precision:
- [ ] `coins` decimals 0.
- [ ] `stars` decimals 0.
- [ ] `ton` decimals 3.
- [ ] Add exchange anchors:
- [ ] `starsPerTon`.
- [ ] `coinsPerStar`.
- [ ] `coinsPerTon`.
- [ ] Add ad economics references:
- [ ] `rewardedViewsPerUsd`.
- [ ] `inrPerUsdSell`.
- [ ] `inrPerUsdBuy`.
- [ ] Add payment policy flags:
- [ ] `defaultPriority`.
- [ ] `allowFallback`.
- [ ] `showAdAlternativeWhenAvailable`.
- [ ] Add `items[]` pricing definitions with:
- [ ] `id`, `category`, `title`.
- [ ] `limits.perDay`.
- [ ] `pricing.coins|stars|ton|ads`.
- [ ] `escalation` settings.

## 3. Backend Data Model
- [ ] Create `EconomyTransaction` model:
- [ ] `userId`, `itemId`, `currencyUsed`, `amountCharged`.
- [ ] `basePrice`, `priceMultiplier`, `adsUsed`, `context`, `createdAt`.
- [ ] Add user economy counters for daily reset:
- [ ] `retryPaidCount`, `solutionPaidCount`, `hintPaidCount`, `boostsBoughtCount`.
- [ ] Add `lastEconomyResetDate` key.
- [ ] Add idempotency support fields if needed for purchase safety.

## 4. Backend API Endpoints
- [ ] Add `GET /api/user/purchase-quote`.
- [ ] Add `POST /api/user/purchase`.
- [ ] Quote endpoint must return:
- [ ] base and current escalated prices.
- [ ] available currencies by current balances.
- [ ] ad alternative availability.
- [ ] Purchase endpoint must:
- [ ] validate item and limits.
- [ ] compute escalated price.
- [ ] charge requested currency.
- [ ] auto-fallback to next currency if enabled.
- [ ] return updated balances and granted rewards.
- [ ] enforce idempotency key to prevent duplicate purchases.
- [ ] Log transaction for every successful purchase.

## 5. Game Integrations
- [ ] Daily puzzle screen integration:
- [ ] add paid retry option with coins/stars/TON + ad.
- [ ] Main game integration:
- [ ] add show solution purchase flow.
- [ ] add hint tier purchases with increasing cost.
- [x] Ticket shop migration complete (legacy Ticket Shop removed).
- [x] Ticket purchases are handled through Store + unified purchase endpoint.

## 6. Store (New Feature)
- [ ] Add Store screen route/tab.
- [ ] Add item cards:
- [ ] Ticket x1.
- [ ] Ticket x3 bundle.
- [ ] 2x coins boost 30m.
- [ ] 2x coins boost 2h.
- [ ] Add currency selector UI with fallback hints.
- [ ] Show real-time balances (coins, stars, TON).
- [ ] Show post-purchase preview before confirm.
- [ ] Show per-item daily remaining limits.

## 7. Boost System
- [ ] Add boost state model and expiry tracking.
- [ ] Apply 2x coin multiplier to eligible rewards only.
- [ ] Exclude non-coin rewards (TON/stars) from boost multiplier.
- [ ] Add anti-stack policy (extend duration vs deny overlap).

## 8. Ad Strategy Rules
- [ ] Keep ad as optional path, never hard mandatory for progress.
- [ ] Keep ad fallback only on selected consumables (retry, hints, solution).
- [ ] Add cooldown and anti-abuse checks for ad-triggered grants.
- [ ] Add telemetry for ad shown vs ad completed vs fallback conversion.

## 9. Analytics & KPIs
- [ ] Track events:
- [ ] `purchase_attempt`, `purchase_success`, `purchase_fail_insufficient`.
- [ ] `currency_used`, `item_id`, `price_multiplier`.
- [ ] `ad_alternative_shown`, `ad_alternative_used`.
- [ ] Monitor economy KPIs:
- [ ] coins earned vs spent per DAU.
- [ ] avg ad views per DAU.
- [ ] stars spend per DAU.
- [ ] TON spend per DAU.
- [ ] retention impact by spender segment.

## 10. Break-Even Calculator (Ops)
- [ ] Create sheet tab `Inputs` with:
- [ ] DAU, ad views/DAU/day.
- [ ] stars spend/DAU/day, TON spend/DAU/day.
- [ ] USD rates and INR FX (buy/sell).
- [ ] variable cost per DAU/day, fixed monthly cost.
- [ ] Create sheet tab `Outputs` with:
- [ ] ARPU by channel (ads/stars/TON).
- [ ] total ARPU, contribution per DAU/day.
- [ ] monthly contribution and monthly profit/loss.
- [ ] break-even DAU.
- [ ] Add scenario tabs:
- [ ] Conservative.
- [ ] Balanced.
- [ ] Aggressive.

## 11. Rollout Plan
- [ ] Phase 1: ship quote + purchase APIs with coins and ads only.
- [ ] Phase 2: enable stars fallback.
- [ ] Phase 3: enable TON fallback.
- [ ] Phase 4: enable dynamic escalation and optimize limits.
- [ ] Add feature flags for each phase.
- [ ] Add rollback toggles for each payment currency.

## 12. QA & Safety
- [ ] Unit tests for price calculation and escalation.
- [ ] Unit tests for fallback chain and insufficient balance.
- [ ] Integration tests for item grants and balance updates.
- [ ] Test daily reset behavior at UTC boundary.
- [ ] Test idempotency with duplicate requests.
- [ ] Test race conditions on rapid taps and parallel requests.
- [ ] Validate no negative balances possible.

## 13. Completion Definition
- [ ] Store is live with at least 4 purchasable items.
- [ ] Puzzle retry + solution + hints use unified purchase flow.
- [ ] All purchases logged in transaction model.
- [ ] Analytics dashboard shows economy KPIs daily.
- [ ] Break-even sheet is maintained weekly.
- [ ] Net coin burn is positive for active cohorts.
