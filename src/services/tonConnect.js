import { TonConnectUI } from '@tonconnect/ui';

let tonConnectUI = null;

const getManifestUrl = () => {
  if (typeof window === 'undefined') return null;
  const envUrl = import.meta.env.VITE_TONCONNECT_MANIFEST_URL;
  if (envUrl) return envUrl;
  return `${window.location.origin}/tonconnect-manifest.json`;
};

export const getTonConnectUI = () => {
  if (tonConnectUI) return tonConnectUI;
  const manifestUrl = getManifestUrl();
  if (!manifestUrl) return null;

  tonConnectUI = new TonConnectUI({
    manifestUrl
  });

  return tonConnectUI;
};

export const connectTonWallet = async () => {
  const ui = getTonConnectUI();
  if (!ui) return null;
  return ui.connectWallet();
};

export const disconnectTonWallet = async () => {
  const ui = getTonConnectUI();
  if (!ui) return null;
  return ui.disconnect();
};

export const getConnectedTonWallet = () => {
  const ui = getTonConnectUI();
  return ui?.wallet || null;
};

export const onTonWalletChange = (handler) => {
  const ui = getTonConnectUI();
  if (!ui) return () => {};
  return ui.onStatusChange(handler);
};
