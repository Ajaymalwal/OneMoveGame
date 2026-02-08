const DEFAULT_AD_DELAY_MS = 800;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const getMonetagFunctionForType = () => 'show_10581038';

export const showAd = async ({ type = 'rewarded', sdkFunction } = {}) => {
  const resolvedFunction = sdkFunction || getMonetagFunctionForType(type);
  const monetagFn = resolvedFunction ? window[resolvedFunction] : undefined;

  if (typeof monetagFn === 'function') {
    return monetagFn();
  }

  if (!import.meta.env.DEV) {
    throw new Error('Monetag SDK function is not configured or unavailable');
  }

  // Placeholder implementation for development/testing
  await sleep(DEFAULT_AD_DELAY_MS);
  return { done: true, state: 'destroy', error: false, description: `${type} ad simulated` };
};

export const showRewardedAd = (options = {}) => showAd({ ...options, type: 'rewarded' });

export const showSmallAd = (options = {}) => showAd({ ...options, type: 'small' });

export const showInterstitialAd = (options = {}) => showAd({ ...options, type: 'interstitial' });
