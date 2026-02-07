# 💰 Ad Monetization Implementation Guide

**Project:** One Move Only - Telegram Mini App  
**Date:** February 3, 2026  
**Ad Networks:** Adsgram & Monetag

---

## 📊 Executive Summary

This document provides comprehensive information for implementing ad monetization in the One Move Only Telegram Mini App using two proven ad networks:

1. **Adsgram** - Telegram-native ad network with 100+ TMA integrations
2. **Monetag** - Multi-format ad network with proven TMA success ($50+/day case studies)

Both networks support Rewarded and Interstitial ad formats, perfect for puzzle games.

---

## 🎯 Ad Networks Comparison

| Feature | Adsgram | Monetag |
|---------|---------|---------|
| **Specialization** | Telegram-native, TON ecosystem | Multi-platform (web, mobile, TMA) |
| **Payment Currency** | USD₮ (since Sept 2024) | USD |
| **Average CPM** | $0.5 - $1 (geo-dependent) | $2+ (starts at $2) |
| **Case Study Earnings** | N/A | $50+/day ($447/period) |
| **Payment Methods** | TON, USD₮ | PayPal, Payoneer, Skrill, WebMoney, Wire Transfer |
| **Minimum Payout** | Varies | $5 |
| **Payment Frequency** | Varies | Weekly |
| **Integration Difficulty** | Easy (React SDK available) | Easy (JavaScript SDK) |
| **Support** | [@adsgramsupport](https://t.me/adsgramsupport) | 24/7 Live Chat, Email |
| **Major Partners** | @gamee, @dotcoin_bot, @Bcoin2048bot | 200+ TMAs, case study: 155K users |

---

## 🎮 Adsgram Integration

### Overview
- **Official Partner:** TON Foundation funded
- **Integration Count:** 100+ Telegram Mini Apps
- **Documentation:** https://docs.adsgram.ai/publisher/
- **Registration:** https://partner.adsgram.ai/registration

### Ad Formats Available

#### 1. **Reward Format**
- User MUST receive a reward for watching ad
- Ad must be expected (triggered by user action)
- Example: "Watch ad to get coins"

#### 2. **Interstitial Format**
- Full-screen interactive ad
- User can close or visit destination
- Shows during natural app pauses
- Example: Between levels, after game over

#### 3. **Task Format** (Native)
- User completes task (subscribe to channel, open mini-app)
- Gets reward upon completion
- No SDK initialization required for this format

### Technical Implementation

#### Step 1: Installation

**Option A: Script Tag (Recommended for our project)**
```html
<!-- Add to index.html <head> tag -->
<script src="https://sad.adsgram.ai/js/sad.min.js"></script>
```

**Option B: NPM Package**
```bash
npm install @adsgram/react
```

#### Step 2: React Hook Implementation

Create `src/hooks/useAdsgram.js`:

```javascript
import { useCallback, useEffect, useRef } from 'react';

export function useAdsgram({ blockId, onReward, onError }) {
  const AdControllerRef = useRef(undefined);

  useEffect(() => {
    AdControllerRef.current = window.Adsgram?.init({ blockId });
  }, [blockId]);

  return useCallback(async () => {
    if (AdControllerRef.current) {
      AdControllerRef.current
        .show()
        .then(() => {
          // User watched ad till the end (or closed in interstitial format)
          onReward();
        })
        .catch((result) => {
          // User got error during ad playback
          onError?.(result);
        });
    } else {
      onError?.({
        error: true,
        done: false,
        state: 'load',
        description: 'Adsgram script not loaded',
      });
    }
  }, [onError, onReward]);
}
```

#### Step 3: Usage Example

```jsx
import { useCallback } from 'react';
import { useAdsgram } from './hooks/useAdsgram';

export function AdRewardButton() {
  const onReward = useCallback(() => {
    // Award coins/lives/undo to user
    console.log('User earned reward!');
    // Update game state here
  }, []);

  const onError = useCallback((result) => {
    console.error('Ad error:', result);
    // Handle error gracefully
  }, []);

  // Replace 'your-block-id' with actual blockId from partner.adsgram.ai
  const showAd = useAdsgram({ 
    blockId: "your-block-id", 
    onReward, 
    onError 
  });

  return (
    <button onClick={showAd}>
      Watch Ad for 10 Coins
    </button>
  );
}
```

#### Step 4: Get Your Block ID

1. Register at https://partner.adsgram.ai/registration
2. Add your Telegram Mini App
3. Create ad placement
4. Copy the `blockId` from your dashboard
5. Replace in code

### API Reference

```typescript
// Initialize SDK
const AdController = window.Adsgram.init({ blockId: "your-block-id" });

// Show ad
AdController.show()
  .then((result: ShowPromiseResult) => {
    // Success: User watched ad or closed interstitial
  })
  .catch((result: ShowPromiseResult) => {
    // Error: Ad failed to load/play
  });

// Result interface
interface ShowPromiseResult {
  done: boolean;        // true if watched till end or closed interstitial
  description: string;  // Event description
  state: 'load' | 'render' | 'playing' | 'destroy';
  error: boolean;       // true if error occurred
}
```

---

## 💎 Monetag Integration

### Overview
- **Specialization:** Multi-platform monetization with TMA support
- **Integration Count:** 200+ Telegram Mini Apps
- **Documentation:** https://docs.monetag.com/
- **Registration:** https://publishers.monetag.com/signUp
- **Support:** https://help.monetag.com/

### Ad Formats Available

#### 1. **Rewarded Interstitial**
- User intentionally watches ad to receive reward
- Triggered by clicking reward button
- **Use Case:** "Watch ad for 50 coins"
- **CPM:** Starts at $2+

#### 2. **Rewarded Popup**
- User clicks element → goes directly to offer page
- No ad screen between click and offer
- Faster than interstitial
- **Use Case:** Task completion, special offers

#### 3. **In-App Interstitial**
- Full-screen interactive banner
- Appears at publisher-determined times
- **Use Case:** App open, level completion, tab switch
- **Non-intrusive:** Natural app pauses

### Case Study Performance

Real publisher case study (Play-to-earn TMA):
- **Users:** 155,000 monthly, 42,000 active
- **Daily Earnings:** Up to $54.44/day
- **Period Earnings:** $447.98
- **CPM Rate:** $5
- **Impressions:** 90,000 per period
- **Top Geos:** Nigeria, Algeria, Bangladesh, Ethiopia, India, Indonesia, Germany, USA, Vietnam, Morocco, Yemen
- **Revenue vs Others:** 60% higher than competing networks

### Technical Implementation

#### Step 1: Registration & Setup

1. Register at https://publishers.monetag.com/signUp
2. Add your Telegram Mini App
3. Create ad placements
4. Get your Ad Tag code from dashboard

#### Step 2: Install Ad Tag

Monetag provides JavaScript SDK through their documentation at https://docs.monetag.com/

**Note:** Specific integration code is provided after registration in your publisher dashboard.

#### Step 3: Ad Placement Types

**Rewarded Interstitial Example:**
```javascript
// User clicks "Watch Ad" button
function showRewardedAd() {
  // Monetag SDK call (code from dashboard)
  // Show full-screen ad
  // On completion: award reward
}
```

**In-App Interstitial Example:**
```javascript
// After game ends
function onGameEnd(won) {
  // Show win/fail screen
  // After 2 seconds, show interstitial ad
  setTimeout(() => {
    // Monetag SDK call
    showInterstitialAd();
  }, 2000);
}
```

### Key Features

1. **AI-Based MultiTag Technology**
   - Automatically optimizes ad selection
   - Boosts CPM by up to 53%
   - Intelligent ad inventory monetization

2. **Payment Options**
   - Weekly payouts (fastest in industry)
   - $5 minimum withdrawal
   - Multiple methods: PayPal, Payoneer, Skrill, WebMoney, Wire Transfer

3. **Publisher Support**
   - 24/7 customer support
   - Personal account manager (for qualified publishers)
   - Quick verification process
   - Responsive assistance

4. **Referral & Priority Programs**
   - Earn extra from referrals
   - Priority benefits unlock as you scale
   - Community support

---

## 🎯 Recommended Placement Strategy for One Move Only

### Current Game Flow
```
Home Screen
  ↓
Normal Game / Daily Puzzle / Map Mode
  ↓
Game Screen (4x4 grid, one move)
  ↓
Win Screen / Fail Screen
  ↓
Home Screen
```

### Suggested Ad Placements

#### 1. **Rewarded Ads** (Primary Monetization)

**A. Undo Feature (High Value)**
```
Location: Game Screen
Trigger: User makes wrong move
Flow: Fail Screen → "Watch ad to Undo" button → Ad → Restore game state
Reward: One undo (saves 10 coins)
Network: Adsgram or Monetag Rewarded Interstitial
Frequency: Once per game
```

**B. Extra Lives/Attempts**
```
Location: Home Screen, Fail Screen
Trigger: User runs out of coins or wants bonus
Flow: Click "Watch ad for 50 coins" → Ad → Award 50 coins
Reward: 50 coins
Network: Adsgram or Monetag Rewarded Interstitial
Frequency: Once per hour (cooldown)
```

**C. Daily Puzzle Bonus**
```
Location: Daily Puzzle Screen
Trigger: After completing (or failing) daily puzzle
Flow: Result Screen → "Watch ad for 2x reward" → Ad → Double coins
Reward: 2x daily puzzle reward (100 coins instead of 50)
Network: Adsgram Rewarded
Frequency: Once per day
```

**D. Level Skip (Map Mode)**
```
Location: Level Select Screen
Trigger: User stuck on level
Flow: "Watch ad to skip level" → Ad → Unlock next level
Reward: Skip one level
Network: Adsgram Rewarded
Frequency: Limited (max 3 per day)
```

#### 2. **Interstitial Ads** (Secondary Monetization)

**A. Between Game Sessions**
```
Location: After returning to Home Screen
Trigger: After completing 3 games
Flow: Win/Fail Screen → Interstitial Ad → Home Screen
Frequency: Every 3 games
Network: Monetag In-App Interstitial
Impact: Low disruption (natural pause)
```

**B. App Launch**
```
Location: On app open (not first-time)
Trigger: User opens app (session start)
Flow: Splash/Loading → Interstitial Ad → Home Screen
Frequency: Once per session (with 30-min cooldown)
Network: Monetag In-App Interstitial
Impact: Minimal (expected delay)
```

**C. Mode Switch**
```
Location: When switching game modes
Trigger: Switch from Normal → Daily Puzzle or Map
Flow: Mode transition → Interstitial Ad → New mode
Frequency: Every 5 mode switches
Network: Adsgram Interstitial
Impact: Low (natural transition)
```

#### 3. **Task Ads** (Optional)

**A. Tasks Screen Integration**
```
Location: Tasks Screen
Trigger: User browses tasks
Flow: Complete task (watch ad, subscribe channel) → Reward
Reward: 25-100 coins per task
Network: Adsgram Task Format
Frequency: Multiple daily
```

---

## 📈 Recommended Implementation Priority

### Phase 1: Core Rewarded Ads (Week 1)
- ✅ Implement Adsgram SDK
- ✅ Add "Watch ad for coins" button (Home Screen)
- ✅ Add "Watch ad to Undo" button (Fail Screen)
- ✅ Backend: Track ad views, award coins server-side
- ✅ Test with both networks

**Expected Revenue:** $10-20/day (at 1000 DAU)

### Phase 2: Strategic Interstitials (Week 2)
- ✅ Add between-game interstitials (every 3 games)
- ✅ Add app launch interstitial (once per session)
- ✅ Implement frequency capping (prevent ad fatigue)
- ✅ A/B test placement timing

**Expected Revenue:** $30-40/day (at 1000 DAU)

### Phase 3: Premium Placements (Week 3)
- ✅ Daily puzzle reward multiplier (2x coins for ad)
- ✅ Level skip feature (map mode)
- ✅ Task system with ad integration
- ✅ Optimize based on analytics

**Expected Revenue:** $50-75/day (at 1000 DAU)

### Phase 4: Optimization (Ongoing)
- ✅ Monitor CPM by geo
- ✅ Test ad frequency adjustments
- ✅ Compare Adsgram vs Monetag performance
- ✅ Adjust placement strategy based on metrics
- ✅ User feedback integration

**Expected Revenue:** $75-100+/day (at 1000 DAU)

---

## 🔧 Technical Implementation Checklist

### Frontend (React/Vite)

- [ ] Add Adsgram script to `index.html`
- [ ] Create `src/hooks/useAdsgram.js` hook
- [ ] Create `src/hooks/useMonetag.js` hook (after registration)
- [ ] Add ad components:
  - [ ] `src/components/ads/RewardedAdButton.jsx`
  - [ ] `src/components/ads/InterstitialAd.jsx`
  - [ ] `src/components/ads/UndoAdButton.jsx`
- [ ] Implement ad state management:
  - [ ] Track ad views per session
  - [ ] Implement cooldown timers
  - [ ] Frequency capping logic
- [ ] Add ad integration to screens:
  - [ ] Home Screen (coins button)
  - [ ] Fail Screen (undo button)
  - [ ] Daily Puzzle Screen (2x reward)
  - [ ] Level Select Screen (skip level)
- [ ] Error handling & fallbacks
- [ ] Loading states for ads
- [ ] User preferences (disable ads with premium?)

### Backend (Node.js/Express/MongoDB)

- [ ] Add ad tracking to User model:
  ```javascript
  adsWatched: {
    total: Number,
    lastWatchedAt: Date,
    todayCount: Number,
    lifetimeEarnings: Number
  }
  ```
- [ ] Create ad endpoints:
  - [ ] `POST /api/ads/reward` - Verify and award reward
  - [ ] `GET /api/ads/available` - Check if user can watch ad
  - [ ] `POST /api/ads/track` - Log ad impression
- [ ] Server-side validation:
  - [ ] Verify ad completion (prevent cheating)
  - [ ] Enforce cooldown periods
  - [ ] Validate reward amounts
  - [ ] Rate limiting
- [ ] Analytics endpoints:
  - [ ] Track CPM by geo
  - [ ] Monitor ad performance
  - [ ] User engagement metrics

### Testing

- [ ] Test ad loading in Telegram Mini App environment
- [ ] Test reward distribution (coins awarded)
- [ ] Test undo functionality with ad
- [ ] Test frequency capping
- [ ] Test error scenarios (ad failed to load)
- [ ] Test on different devices/platforms
- [ ] Test with slow/no internet connection
- [ ] Verify analytics tracking

### Monitoring & Analytics

- [ ] Dashboard for ad metrics:
  - [ ] Total impressions
  - [ ] CPM by network
  - [ ] Earnings per day/week/month
  - [ ] User engagement (% who watch ads)
  - [ ] Conversion rate by placement
- [ ] A/B testing framework
- [ ] User feedback collection
- [ ] Performance monitoring (load times)

---

## 💰 Revenue Projections

### Conservative Estimates

| DAU | Avg CPM | Impressions/User | Daily Revenue | Monthly Revenue |
|-----|---------|------------------|---------------|-----------------|
| 100 | $2 | 2 | $0.40 | $12 |
| 500 | $2 | 2 | $2 | $60 |
| 1,000 | $2 | 2 | $4 | $120 |
| 5,000 | $3 | 3 | $45 | $1,350 |
| 10,000 | $3 | 3 | $90 | $2,700 |
| 50,000 | $4 | 4 | $800 | $24,000 |

### Optimistic Estimates (Based on Case Studies)

| DAU | Avg CPM | Impressions/User | Daily Revenue | Monthly Revenue |
|-----|---------|------------------|---------------|-----------------|
| 1,000 | $5 | 4 | $20 | $600 |
| 5,000 | $5 | 4 | $100 | $3,000 |
| 10,000 | $5 | 5 | $250 | $7,500 |
| 42,000 | $5 | 5 | $1,050 | $31,500 |
| 155,000 | $5 | 5 | $3,875 | $116,250 |

**Note:** Actual revenue depends on:
- User geography (Nigeria, India = lower CPM; USA, Germany = higher CPM)
- Ad placement quality
- User engagement rate
- Ad format mix (rewarded vs interstitial)
- Network performance

---

## 🚀 Registration & Setup Steps

### Adsgram Setup

1. **Register**
   - Visit: https://partner.adsgram.ai/registration?code=NewFriend
   - Sign up with Telegram account

2. **Add Mini App**
   - Dashboard → Add Application
   - Enter your bot username (@YourBot)
   - Submit for moderation

3. **Create Ad Placement**
   - Choose format (Reward/Interstitial/Task)
   - Get `blockId`
   - Copy to code

4. **Implement & Test**
   - Add SDK to project
   - Test in Telegram Mini App
   - Submit for review

5. **Go Live**
   - Wait for approval (usually 24-48h)
   - Start earning

### Monetag Setup

1. **Register**
   - Visit: https://publishers.monetag.com/signUp
   - Create account

2. **Add Mini App**
   - Dashboard → Add Site
   - Select "Telegram Mini App"
   - Enter app URL

3. **Create Ad Tags**
   - Choose ad format
   - Get integration code
   - Configure settings

4. **Implement**
   - Add code to project
   - Test thoroughly

5. **Verification**
   - Submit for quick verification
   - Get personal manager (if qualified)
   - Start earning (weekly payouts)

---

## 📞 Support & Resources

### Adsgram
- **Documentation:** https://docs.adsgram.ai/publisher/
- **Support Bot:** [@adsgramsupport](https://t.me/adsgramsupport)
- **Community:** [@adsgram_ai](https://t.me/adsgram_ai)
- **Dashboard:** https://partner.adsgram.ai/

### Monetag
- **Documentation:** https://docs.monetag.com/
- **Help Center:** https://help.monetag.com/
- **Support Email:** support@monetag.com
- **Live Chat:** Available in dashboard 24/7
- **Dashboard:** https://publishers.monetag.com/

---

## ⚠️ Important Considerations

### User Experience
- **Don't overdo it:** Too many ads = user churn
- **Value exchange:** Always give something for ad views
- **Respect time:** Ads should be 15-30 seconds max
- **No surprises:** Users should expect ads (button click)
- **Graceful fallbacks:** Handle ad load failures elegantly

### Telegram Guidelines
- Comply with Telegram Mini App policies
- Don't force ads to progress
- Respect user choice
- Ensure ads don't break app functionality
- Follow content guidelines

### Performance
- Lazy load ad SDKs
- Don't block app startup
- Cache ad availability
- Handle slow networks
- Monitor bundle size impact

### Security
- Server-side reward validation (prevent cheating)
- Rate limiting on ad endpoints
- Verify ad completion via backend
- Don't trust client-side ad status
- Log all ad events for auditing

### Analytics & Optimization
- Track user engagement with ads
- Monitor CPM trends by geography
- A/B test ad placements
- Collect user feedback
- Iterate based on data

---

## 📋 Next Steps

1. **Decision Time:**
   - Choose primary network (Adsgram recommended for start)
   - Or use both (A/B test)
   - Define initial placement strategy

2. **Registration:**
   - Sign up for chosen network(s)
   - Submit app for review
   - Get API keys/Block IDs

3. **Implementation:**
   - Follow technical checklist
   - Start with Phase 1 (rewarded ads only)
   - Test thoroughly in Telegram environment

4. **Launch:**
   - Soft launch with limited ads
   - Monitor metrics closely
   - Gather user feedback
   - Iterate and optimize

5. **Scale:**
   - Add more placements gradually
   - Optimize based on performance
   - Expand to multiple networks
   - Maximize revenue while maintaining UX

---

## 🎯 Success Metrics to Track

- **Impressions:** Total ad views
- **Fill Rate:** % of ad requests filled
- **Click-Through Rate (CTR):** % of users clicking ads
- **eCPM:** Effective cost per 1000 impressions
- **Revenue per User (RPU):** Average revenue per active user
- **Ad Engagement Rate:** % of users who watch ads
- **Retention Impact:** User retention before/after ads
- **Session Length:** Impact of ads on session duration
- **Conversion Rate:** % of users who watch ads when offered

---

**Last Updated:** February 3, 2026  
**Status:** Ready for Implementation  
**Next Action:** Choose network and register
