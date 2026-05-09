const DEFAULT_AD_DELAY_MS = 800;
const DEFAULT_INTERVAL_AD_MS = 4 * 60 * 1000;
// For interval ads, we track the last shown time to prevent showing ads too frequently
let lastAdShownAt = 0;
let adShowing = false;
const MIN_AD_INTERVAL_MS = 16000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getBooleanEnv = (value, fallback = false) => {
  if (value === undefined || value === null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
};

const getNumberEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const normalizeRequestIdPart = (value) => {
  if (!value) return "";
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
};

const createAdRequestId = (type, requestVar) => {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const requestPart = normalizeRequestIdPart(requestVar);
  return requestPart
    ? `${type}_${requestPart}_${Date.now()}_${randomPart}`
    : `${type}_${Date.now()}_${randomPart}`;
};

const getMonetagFunctionForType = (type) => {
  if (type === "rewarded")
    return (
      import.meta.env.VITE_MONETAG_REWARDED_SDK_FUNCTION ||
      import.meta.env.VITE_MONETAG_SDK_FUNCTION ||
      "show_10581038"
    );
  if (type === "interstitial")
    return (
      import.meta.env.VITE_MONETAG_INTERSTITIAL_SDK_FUNCTION ||
      import.meta.env.VITE_MONETAG_SDK_FUNCTION ||
      "show_10581038"
    );
  if (type === "small")
    return (
      import.meta.env.VITE_MONETAG_SMALL_SDK_FUNCTION ||
      import.meta.env.VITE_MONETAG_SDK_FUNCTION ||
      "show_10581038"
    );
  return import.meta.env.VITE_MONETAG_SDK_FUNCTION || "show_10581038";
};

export const showAd = async ({
  type = "rewarded",
  sdkFunction,
  requestVar,
  ymid,
} = {}) => {
  const resolvedFunction = sdkFunction || getMonetagFunctionForType(type);
  const monetagFn = resolvedFunction ? window[resolvedFunction] : undefined;
  const payload = {
    ymid: ymid || createAdRequestId(type, requestVar),
  };

  const now = Date.now();
  if (adShowing) {
    throw new Error("An ad is already showing");
  }

  if (now - lastAdShownAt < MIN_AD_INTERVAL_MS) {
    throw new Error("Ad cooldown active");
  }

  adShowing = true;

  if (requestVar) {
    payload.requestVar = requestVar;
  }
  try {
    if (typeof monetagFn === "function") {
      const result = await monetagFn(payload);
      lastAdShownAt = Date.now();
      return result;
    }

    if (!import.meta.env.DEV) {
      throw new Error("Monetag SDK function is not configured or unavailable");
    }

    // Placeholder implementation for development/testing
    await sleep(DEFAULT_AD_DELAY_MS);
    lastAdShownAt = Date.now();
    return {
      done: true,
      state: "destroy",
      error: false,
      description: `${type} ad simulated`,
    };
  } catch (error) {
    throw error;
  } finally {
    adShowing = false;
  }
};

export const showRewardedAd = (options = {}) =>
  showAd({ ...options, type: "rewarded" });

export const showSmallAd = (options = {}) =>
  showAd({ ...options, type: "small" });

export const showInterstitialAd = (options = {}) =>
  showAd({ ...options, type: "interstitial" });

export const getIntervalAdSettings = () => ({
  enabled: getBooleanEnv(
    import.meta.env.VITE_MONETAG_INTERVAL_AD_ENABLED,
    false,
  ),
  intervalMs: getNumberEnv(
    import.meta.env.VITE_MONETAG_INTERVAL_AD_MS,
    DEFAULT_INTERVAL_AD_MS,
  ),
  initialDelayMs: getNumberEnv(
    import.meta.env.VITE_MONETAG_INTERVAL_AD_INITIAL_DELAY_MS,
    DEFAULT_INTERVAL_AD_MS,
  ),
});

export const startIntervalAds = ({
  intervalMs,
  initialDelayMs = intervalMs,
  shouldShow = () => true,
  requestVar = "interval_ad",
  onShown,
  onError,
} = {}) => {
  const resolvedIntervalMs = getNumberEnv(intervalMs, DEFAULT_INTERVAL_AD_MS);
  const resolvedInitialDelayMs = getNumberEnv(
    initialDelayMs,
    resolvedIntervalMs,
  );
  let timerId = null;
  let stopped = false;
  let showing = false;

  const scheduleNext = (delayMs = resolvedIntervalMs) => {
    if (stopped) return;
    timerId = window.setTimeout(run, delayMs);
  };

  const run = async () => {
    if (stopped) return;

    if (showing || document.visibilityState === "hidden" || !shouldShow()) {
      scheduleNext();
      return;
    }

    showing = true;
    try {
      const resolvedRequestVar =
        typeof requestVar === "function" ? requestVar() : requestVar;
      const result = await showInterstitialAd({
        requestVar: resolvedRequestVar,
      });
      onShown?.(result);
    } catch (error) {
      onError?.(error);
    } finally {
      showing = false;
      scheduleNext();
    }
  };

  scheduleNext(resolvedInitialDelayMs);

  return () => {
    stopped = true;
    if (timerId) window.clearTimeout(timerId);
  };
};
