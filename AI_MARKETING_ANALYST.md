## AI Marketing Analyst Brief — OneMoveGame

### Purpose
- Give an AI a concise, structured understanding of the app for digital marketing analysis, KPI tracking, growth ideas, and recommended product updates.

### Quick App Summary
- Name: OneMoveGame
- Platforms: Web (Vite frontend), Backend: Node/Express + MongoDB
- Core concept: Casual puzzle/game with leaderboards, rewards, daily puzzles, and in-app monetization (ads, rewards).

### Target Audience
- Casual mobile/web players who enjoy quick puzzle sessions and competing on leaderboards.
- Age: broad (13-45), competitive/social players who respond to reward loops.

### Core Features (for marketing focus)
- Daily puzzles & attempts — retention anchor.
- Leaderboards & rewards — drives social competition and sharing.
- In-game purchases / top-ups and stars economy — monetization path.
- Analytics and suspicious activity logs — quality signals for LTV.

### Key User Flows
1. Onboard → play tutorial → complete first puzzle → see leaderboard → share/invite.
2. Daily visit → attempt daily puzzle → watch ads for extra attempts/boosts → purchase stars if needed.
3. Compete on leaderboard → earn rewards/payouts → return for streaks.

### Monetization & Revenue Signals to Track
- Ad impressions, ad CTR, ad revenue per DAU
- Purchases: conversion rate from free → paid, average order value (AOV)
- Stars top-up frequency, lifetime value (LTV) cohorts
- Reward redemptions and fulfillment (TonPayouts / StarsPayout)

### Essential Analytics Events (suggested names)
- `session_start`, `session_end`
- `puzzle_start`, `puzzle_complete`, `puzzle_failed`
- `daily_puzzle_view`, `daily_puzzle_attempt`
- `leaderboard_view`, `leaderboard_rank_change`
- `ad_shown`, `ad_clicked`, `ad_reward_claimed`
- `purchase_initiated`, `purchase_completed`
- `share_invite`, `invite_accepted`

### KPIs to Monitor
- DAU / MAU, retention D1/D7/D28
- ARPDAU, ARPPU, purchase conversion
- Ad eCPM and ad revenue per session
- Average session length and puzzles per session
- Virality metrics: invites per user, invite conversion

### Marketing Channels & Assets
- App landing page / index.html: optimize meta, OG tags, screenshots
- Social: short gameplay clips, leaderboard highlights, user testimonials
- Paid UA: target competitive-casual players; creatives emphasizing rewards and leaderboards
- Email & push: daily puzzle reminder, leaderboard alerts, limited-time events

### Growth Experiments & Ideas
- Onboarding A/B: simplified tutorial vs full-feature walkthrough to improve conversion to first purchase.
- Incentivized invites: reward both inviter and invitee with stars for first purchase or first 3 plays.
- Retention push: timed notifications for leaderboard climbs or friend challenge prompts.
- Ad stack test: compare rewarded vs interstitial placements to maximize ARPDAU without hurting retention.

### Product Update Ideas (marketing-focused)
- Social leaderboard pages with shareable badges and images for social posts.
- Limited-time themed puzzles/events to re-engage lapsed users.
- Daily streak boosters purchasable or rewarded via watching an ad.
- Cross-promotion banners for new features or referral campaigns in-game.

### A/B Test Ideas
- Pricing test: multiple price points for star top-ups and bundles.
- Reward pacing: different reward frequencies for daily puzzles to find optimal retention.
- CTA wording and placement on purchase flows and store.

### Data & Access Notes for the AI
- Backend has models such as `User`, `GameStats`, `LeaderboardEntry`, `StarsTopup`, `StarsPayout`, `AdEvent`.
- Use event logs and cohort exports (`data_exports/anonymized_mongodb/`) to compute retention and LTV.
- Prefer weekly cohort analysis and funnel conversion snapshots for UA optimization.

### Actionable Tasks for an AI Analyst
1. Generate a prioritized marketing roadmap (growth experiments + implementation effort).
2. Produce weekly KPI dashboard spec with data sources and queries.
3. Suggest 5 creative ad concepts and copy variants for paid UA.
4. Produce onboarding and retention A/B test matrix with sample success metrics.

### Example AI Prompts
- "Analyze last 8 weeks of DAU and D7 retention from `data_exports/anonymized_mongodb/gamestats.json`. Identify correlation with ad revenue changes and suggest 3 growth experiments."  
- "Propose 5 marketing creatives aimed at boosting first-purchase conversion, aligned with the app's leaderboard and rewards features."  
- "Create a weekly dashboard spec listing events, KPIs, and SQL/Mongo aggregation queries needed to compute ARPDAU and LTV cohorts."  

### Next Steps for Team
- Connect analytics pipeline to track the suggested events if missing.
- Export sample cohorts and ad-event correlations for AI analysis.
- Iterate creatives and A/B tests and feed results back to AI for recommendations.

---
_File generated to help AI act as a digital marketing analyst for OneMoveGame._
