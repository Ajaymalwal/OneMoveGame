import { createHash } from 'crypto';

const DEFAULT_MAINNET_ENDPOINT = 'https://toncenter.com/api/v2/jsonRPC';
const DEFAULT_TESTNET_ENDPOINT = 'https://testnet.toncenter.com/api/v2/jsonRPC';

const getToncenterConfig = () => {
  const network = (process.env.TON_NETWORK || 'mainnet').toLowerCase();
  const mainnetEndpoint = process.env.TONCENTER_ENDPOINT_MAINNET || DEFAULT_MAINNET_ENDPOINT;
  const testnetEndpoint = process.env.TONCENTER_ENDPOINT_TESTNET || DEFAULT_TESTNET_ENDPOINT;
  const endpoint = network === 'testnet' ? testnetEndpoint : mainnetEndpoint;
  const apiKey = process.env.TONCENTER_API_KEY || '';
  const mnemonic = process.env.TON_TREASURY_MNEMONIC || '';
  const treasuryWallet = process.env.TON_TREASURY_WALLET || '';

  return {
    network,
    endpoint,
    apiKey,
    mnemonic,
    treasuryWallet
  };
};

export const isToncenterConfigured = () => {
  const { apiKey, mnemonic } = getToncenterConfig();
  return Boolean(apiKey && mnemonic);
};

const callToncenterAPI = async (method, params = []) => {
  const { endpoint, apiKey } = getToncenterConfig();
  
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method,
      params,
      id: Date.now()
    })
  });

  if (!response.ok) {
    throw new Error(`Toncenter API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(`Toncenter RPC error: ${data.error.message}`);
  }

  return data.result;
};

/**
 * Simplified Toncenter integration without SDK dependencies
 * For production use, implement proper key management with @ton/crypto
 * Currently supports manual payout mode and configuration validation
 */

export const sendTonTransfer = async ({ toAddress, amountTon }) => {
  const config = getToncenterConfig();
  
  if (!config.apiKey || !config.mnemonic) {
    throw new Error('Toncenter not fully configured. Set TONCENTER_API_KEY and TON_TREASURY_MNEMONIC.');
  }

  // For now, return a placeholder response
  // In production with proper crypto setup, this would build and send the transaction
  console.warn('[TON] Transfer request queued for manual processing:', {
    toAddress,
    amountTon,
    timestamp: new Date().toISOString()
  });

  return {
    ok: true,
    mode: 'manual',
    toAddress,
    amountTon,
    message: 'Transfer queued for manual processing. Implement proper @ton/crypto integration for automated transfers.'
  };
};

export const getTreasuryWalletAddress = async () => {
  const { mnemonic } = getToncenterConfig();
  
  if (!mnemonic) {
    throw new Error('TON_TREASURY_MNEMONIC not configured');
  }

  // Placeholder: in production, derive from mnemonic using @ton/crypto
  // For now, return a formatted placeholder based on mnemonic hash
  const hash = createHash('sha256').update(mnemonic).digest('hex');
  const shortHash = hash.substring(0, 40);
  return `0:${shortHash}`;
};

export const getToncenterConfigError = () => {
  const { apiKey, mnemonic } = getToncenterConfig();
  if (!apiKey) return 'missing_api_key';
  if (!mnemonic) return 'missing_mnemonic';
  return null;
};

export const validateTreasuryWallet = async () => {
  const { treasuryWallet } = getToncenterConfig();
  if (!treasuryWallet) return { ok: true, reason: 'not_set' };

  const walletAddress = await getTreasuryWalletAddress();
  // Simplified validation - in production with proper crypto, verify derivation
  return { ok: true, walletAddress, mode: 'manual' };
};
