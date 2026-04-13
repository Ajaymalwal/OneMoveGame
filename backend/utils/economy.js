export const getNumber = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const getUtcDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

export const PURCHASE_CURRENCY_ORDER = ['coins', 'stars', 'ton'];

export const buildPurchaseCurrencySequence = (requestedCurrency = 'coins') => {
  const requested = PURCHASE_CURRENCY_ORDER.includes(requestedCurrency)
    ? requestedCurrency
    : 'coins';

  const sequence = [requested];
  for (const currency of PURCHASE_CURRENCY_ORDER) {
    if (currency === requested) continue;
    // Stricter spend control: never auto-fallback into stars unless user selected stars.
    if (currency === 'stars' && requested !== 'stars') continue;
    sequence.push(currency);
  }

  return sequence;
};

export const ECONOMY_ITEMS = {
  daily_retry_extra_attempt: {
    id: 'daily_retry_extra_attempt',
    category: 'daily_puzzle',
    title: 'Daily Retry +1',
    limits: { perDay: 6 },
    pricing: { coins: 25, stars: 1, ton: 0.003, ads: { views: 1, enabled: true } },
    escalation: { enabled: true, multiplierPerRepeat: 1.2, maxMultiplier: 2.5 },
    counterKey: 'retryPaidCount',
    grant: { consumable: 'daily_retry' }
  },
  main_show_solution: {
    id: 'main_show_solution',
    category: 'main_game',
    title: 'Show Solution',
    limits: { perDay: 3 },
    pricing: { coins: 80, stars: 4, ton: 0.01, ads: { views: 2, enabled: true } },
    escalation: { enabled: true, multiplierPerRepeat: 1.35, maxMultiplier: 3 },
    counterKey: 'solutionPaidCount',
    grant: { consumable: 'show_solution' }
  },
  main_hint_t1: {
    id: 'main_hint_t1',
    category: 'main_game',
    title: 'Hint I',
    limits: { perDay: 20 },
    pricing: { coins: 20, stars: 1, ton: 0.002, ads: { views: 1, enabled: true } },
    escalation: { enabled: false },
    counterKey: 'hintPaidCount',
    grant: { consumable: 'hint_t1' }
  },
  main_hint_t2: {
    id: 'main_hint_t2',
    category: 'main_game',
    title: 'Hint II',
    limits: { perDay: 20 },
    pricing: { coins: 40, stars: 2, ton: 0.004, ads: { views: 1, enabled: true } },
    escalation: { enabled: false },
    counterKey: 'hintPaidCount',
    grant: { consumable: 'hint_t2' }
  },
  main_hint_t3: {
    id: 'main_hint_t3',
    category: 'main_game',
    title: 'Hint III',
    limits: { perDay: 20 },
    pricing: { coins: 70, stars: 4, ton: 0.008, ads: { views: 0, enabled: false } },
    escalation: { enabled: false },
    counterKey: 'hintPaidCount',
    grant: { consumable: 'hint_t3' }
  },
  store_ticket_x1: {
    id: 'store_ticket_x1',
    category: 'store',
    title: 'Ticket x1',
    limits: { perDay: 20 },
    pricing: { coins: 100, stars: 1, ton: 0.01, ads: { views: 0, enabled: false } },
    escalation: { enabled: false },
    counterKey: 'boostsBoughtCount',
    grant: { tickets: 1 }
  },
  store_ticket_x3: {
    id: 'store_ticket_x3',
    category: 'store',
    title: 'Ticket x3',
    limits: { perDay: 20 },
    pricing: { coins: 280, stars: 3, ton: 0.03, ads: { views: 0, enabled: false } },
    escalation: { enabled: false },
    counterKey: 'boostsBoughtCount',
    grant: { tickets: 3 }
  },
  store_boost_2x_30m: {
    id: 'store_boost_2x_30m',
    category: 'store',
    title: '2x Coins (30m)',
    limits: { perDay: 2 },
    pricing: { coins: 220, stars: 2, ton: 0.02, ads: { views: 0, enabled: false } },
    escalation: { enabled: false },
    counterKey: 'boostsBoughtCount',
    grant: { boostMultiplier: 2, boostDurationMinutes: 30 }
  },
  store_boost_2x_2h: {
    id: 'store_boost_2x_2h',
    category: 'store',
    title: '2x Coins (2h)',
    limits: { perDay: 2 },
    pricing: { coins: 600, stars: 5, ton: 0.05, ads: { views: 0, enabled: false } },
    escalation: { enabled: false },
    counterKey: 'boostsBoughtCount',
    grant: { boostMultiplier: 2, boostDurationMinutes: 120 }
  }
};

export const resetDailyEconomyStats = (user) => {
  const todayKey = getUtcDateKey();
  if (!user.economyStats || user.economyStats.lastResetDate !== todayKey) {
    user.economyStats = {
      lastResetDate: todayKey,
      retryPaidCount: 0,
      solutionPaidCount: 0,
      hintPaidCount: 0,
      boostsBoughtCount: 0
    };
  }
};

export const roundTon = (value) => Math.round(value * 1000) / 1000;

export const computeItemPricing = (item, count = 0) => {
  const escalation = item.escalation || { enabled: false };
  const multiplier = escalation.enabled
    ? Math.min(
      escalation.maxMultiplier || 3,
      Math.pow(escalation.multiplierPerRepeat || 1, count)
    )
    : 1;

  return {
    multiplier,
    coins: Math.max(1, Math.ceil(item.pricing.coins * multiplier)),
    stars: Math.max(1, Math.ceil(item.pricing.stars * multiplier)),
    ton: roundTon(Math.max(0.001, item.pricing.ton * multiplier)),
    ads: item.pricing.ads
  };
};

export const applyPurchaseGrant = (user, item) => {
  const granted = {
    tickets: 0,
    boostMultiplier: null,
    boostDurationMinutes: null,
    consumable: null
  };

  if (item.grant?.tickets) {
    const qty = Math.max(1, getNumber(item.grant.tickets, 1));
    user.tickets = (user.tickets || 0) + qty;
    granted.tickets = qty;
  }

  if (item.grant?.boostMultiplier && item.grant?.boostDurationMinutes) {
    const durationMinutes = Math.max(1, getNumber(item.grant.boostDurationMinutes, 30));
    const multiplier = Number(item.grant.boostMultiplier) || 2;
    const now = Date.now();
    const currentExpiryTs = user.activeBoost?.expiresAt
      ? new Date(user.activeBoost.expiresAt).getTime()
      : 0;
    const baseTs = currentExpiryTs > now ? currentExpiryTs : now;
    const nextExpiry = new Date(baseTs + (durationMinutes * 60 * 1000));
    user.activeBoost = {
      id: item.id,
      multiplier,
      expiresAt: nextExpiry
    };
    granted.boostMultiplier = multiplier;
    granted.boostDurationMinutes = durationMinutes;
  }

  if (item.grant?.consumable) {
    granted.consumable = item.grant.consumable;
  }

  return granted;
};
