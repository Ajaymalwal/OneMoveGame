import { Address, TonClient, WalletContractV4, internal, toNano, SendMode } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';

const DEFAULT_MAINNET_ENDPOINT = 'https://toncenter.com/api/v2/jsonRPC';
const DEFAULT_TESTNET_ENDPOINT = 'https://testnet.toncenter.com/api/v2/jsonRPC';

let cachedClient = null;
let cachedClientKey = null;
let cachedWalletContext = null;
let cachedWalletContextKey = null;

const getToncenterConfig = () => {
  const network = (process.env.TON_NETWORK || 'mainnet').toLowerCase();
  const mainnetEndpoint = process.env.TONCENTER_ENDPOINT_MAINNET || DEFAULT_MAINNET_ENDPOINT;
  const testnetEndpoint = process.env.TONCENTER_ENDPOINT_TESTNET || DEFAULT_TESTNET_ENDPOINT;
  const endpoint = network === 'testnet' ? testnetEndpoint : mainnetEndpoint;
  const apiKey = process.env.TONCENTER_API_KEY || '';
  const mnemonic = process.env.TON_TREASURY_MNEMONIC || '';
  const treasuryWallet = process.env.TON_TREASURY_WALLET || '';
  const workchain = Number.parseInt(process.env.TON_TREASURY_WORKCHAIN || '0', 10);
  const transferTimeoutMs = Number.parseInt(process.env.TON_TRANSFER_TIMEOUT_MS || '45000', 10);

  return {
    network,
    endpoint,
    apiKey,
    mnemonic,
    treasuryWallet,
    workchain: Number.isFinite(workchain) ? workchain : 0,
    transferTimeoutMs: Number.isFinite(transferTimeoutMs) ? transferTimeoutMs : 45000
  };
};

export const isToncenterConfigured = () => {
  const { apiKey, mnemonic } = getToncenterConfig();
  return Boolean(apiKey && mnemonic);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const normalizeAddress = (value) => {
  if (!value) return null;
  try {
    return Address.parse(value).toString({ bounceable: false, testOnly: false });
  } catch {
    return null;
  }
};

const getTonClient = () => {
  const { endpoint, apiKey } = getToncenterConfig();
  const key = `${endpoint}|${apiKey}`;

  if (cachedClient && cachedClientKey === key) return cachedClient;

  cachedClient = new TonClient({ endpoint, apiKey: apiKey || undefined });
  cachedClientKey = key;
  return cachedClient;
};

const getWalletContext = async () => {
  const { mnemonic, workchain } = getToncenterConfig();
  const normalizedMnemonic = mnemonic.trim().toLowerCase();
  const cacheKey = `${normalizedMnemonic}|${workchain}`;

  if (cachedWalletContext && cachedWalletContextKey === cacheKey) {
    return cachedWalletContext;
  }

  const words = normalizedMnemonic.split(/\s+/).filter(Boolean);
  if (words.length !== 24) {
    throw new Error('invalid_mnemonic_word_count');
  }

  const keyPair = await mnemonicToPrivateKey(words);
  const wallet = WalletContractV4.create({
    workchain,
    publicKey: keyPair.publicKey
  });

  cachedWalletContext = {
    wallet,
    keyPair,
    address: wallet.address
  };
  cachedWalletContextKey = cacheKey;
  return cachedWalletContext;
};

const waitForSeqnoAdvance = async (walletContract, startSeqno, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const seqno = await walletContract.getSeqno();
    if (seqno > startSeqno) return seqno;
    await sleep(1500);
  }

  throw new Error('transfer_confirmation_timeout');
};

export const sendTonTransfer = async ({ toAddress, amountTon }) => {
  const config = getToncenterConfig();
  
  if (!config.apiKey || !config.mnemonic) {
    throw new Error('Toncenter not fully configured. Set TONCENTER_API_KEY and TON_TREASURY_MNEMONIC.');
  }

  const destination = Address.parse(toAddress);
  const amountNano = toNano(String(amountTon));
  if (amountNano <= 0n) {
    throw new Error('invalid_transfer_amount');
  }

  const client = getTonClient();
  const { wallet, keyPair, address } = await getWalletContext();
  const walletContract = client.open(wallet);
  const seqno = await walletContract.getSeqno();

  try {
    await walletContract.sendTransfer({
      seqno,
      secretKey: keyPair.secretKey,
      sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [
        internal({
          to: destination,
          value: amountNano,
          bounce: false
        })
      ]
    });
  } catch (error) {
    if (error.message?.includes('Failed to unpack account state') || error.message?.includes('account_state')) {
      const err = new Error('wallet_not_initialized');
      err.code = 'WALLET_NOT_INITIALIZED';
      err.details = 'Treasury wallet not initialized on-chain. Send 0.1+ TON to activate it first.';
      throw err;
    }
    throw error;
  }

  const confirmedSeqno = await waitForSeqnoAdvance(
    walletContract,
    seqno,
    config.transferTimeoutMs
  );

  return {
    ok: true,
    mode: 'auto',
    network: config.network,
    fromAddress: address.toString({ bounceable: false, testOnly: config.network === 'testnet' }),
    toAddress: destination.toString({ bounceable: false, testOnly: config.network === 'testnet' }),
    amountTon,
    amountNano: amountNano.toString(),
    seqno,
    confirmedSeqno
  };
};

export const getTreasuryWalletAddress = async () => {
  const { mnemonic, network } = getToncenterConfig();
  
  if (!mnemonic) {
    throw new Error('TON_TREASURY_MNEMONIC not configured');
  }

  const { address } = await getWalletContext();
  return address.toString({ bounceable: false, testOnly: network === 'testnet' });
};

export const getToncenterConfigError = () => {
  const { apiKey, mnemonic } = getToncenterConfig();
  if (!apiKey) return 'missing_api_key';
  if (!mnemonic) return 'missing_mnemonic';
  const words = mnemonic.trim().split(/\s+/).filter(Boolean);
  if (words.length !== 24) return 'invalid_mnemonic';
  return null;
};

export const validateTreasuryWallet = async () => {
  const { treasuryWallet } = getToncenterConfig();
  if (!treasuryWallet) return { ok: true, reason: 'not_set' };

  const walletAddress = await getTreasuryWalletAddress();
  const expected = normalizeAddress(treasuryWallet);
  const actual = normalizeAddress(walletAddress);

  if (!expected) return { ok: false, reason: 'invalid_treasury_wallet_format', walletAddress };
  if (!actual) return { ok: false, reason: 'invalid_derived_wallet', walletAddress };
  if (expected !== actual) {
    return {
      ok: false,
      reason: 'wallet_mismatch',
      expectedWallet: expected,
      derivedWallet: actual
    };
  }

  return { ok: true, walletAddress: actual, mode: 'auto' };
};
