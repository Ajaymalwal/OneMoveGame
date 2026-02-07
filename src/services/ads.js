const DEFAULT_AD_DELAY_MS = 800;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const getMonetagFunctionForType = (type) => {
  if (type === 'rewarded') return import.meta.env.VITE_MONETAG_REWARDED_SDK_FUNCTION;
  if (type === 'interstitial') return import.meta.env.VITE_MONETAG_INTERSTITIAL_SDK_FUNCTION;
  if (type === 'small') return import.meta.env.VITE_MONETAG_SMALL_SDK_FUNCTION;
  return import.meta.env.VITE_MONETAG_SDK_FUNCTION;
};

export const showAd = async ({ type = 'rewarded', sdkFunction } = {}) => {
  const resolvedFunction = sdkFunction || getMonetagFunctionForType(type);
  const monetagFn = resolvedFunction ? window[resolvedFunction] : undefined;

  if (typeof monetagFn === 'function') {
    return monetagFn();
  }

  // Placeholder implementation for development/testing
  await sleep(DEFAULT_AD_DELAY_MS);
  return { done: true, state: 'destroy', error: false, description: `${type} ad simulated` };
};

export const showRewardedAd = (options = {}) => showAd({ ...options, type: 'rewarded' });

export const showSmallAd = (options = {}) => showAd({ ...options, type: 'small' });

export const showInterstitialAd = (options = {}) => showAd({ ...options, type: 'interstitial' });
