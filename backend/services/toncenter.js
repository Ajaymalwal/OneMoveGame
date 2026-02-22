import { Address, TonClient, WalletContractV4, WalletContractV5R1, internal, toNano, SendMode } from '@ton/ton';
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
  const walletVersionRaw = (process.env.TON_TREASURY_WALLET_VERSION || 'v4').toLowerCase();
  const subwalletNumber = Number.parseInt(process.env.TON_TREASURY_SUBWALLET_NUMBER || '0', 10);
  const workchain = Number.parseInt(process.env.TON_TREASURY_WORKCHAIN || '0', 10);
  const transferTimeoutMs = Number.parseInt(process.env.TON_TRANSFER_TIMEOUT_MS || '45000', 10);

  const walletVersion = ['v5', 'v5r1', 'w5'].includes(walletVersionRaw)
    ? 'v5r1'
    : 'v4';

  return {
    network,
    endpoint,
    apiKey,
    mnemonic,
    treasuryWallet,
    walletVersion,
    subwalletNumber: Number.isFinite(subwalletNumber) ? subwalletNumber : 0,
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

const formatNanoToTon = (value) => {
  if (value === null || value === undefined) return null;

  const nano = typeof value === 'bigint' ? value : BigInt(value);
  const sign = nano < 0n ? '-' : '';
  const absolute = nano < 0n ? -nano : nano;
  const whole = absolute / 1000000000n;
  const fractional = absolute % 1000000000n;
  const fractionalText = fractional.toString().padStart(9, '0').replace(/0+$/, '');

  if (!fractionalText) return `${sign}${whole.toString()}`;
  return `${sign}${whole.toString()}.${fractionalText}`;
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
  const { mnemonic, workchain, walletVersion, network, subwalletNumber } = getToncenterConfig();
  const normalizedMnemonic = mnemonic.trim().toLowerCase();
  const cacheKey = `${normalizedMnemonic}|${workchain}|${walletVersion}|${network}|${subwalletNumber}`;

  if (cachedWalletContext && cachedWalletContextKey === cacheKey) {
    return cachedWalletContext;
  }

  const words = normalizedMnemonic.split(/\s+/).filter(Boolean);
  if (words.length !== 24) {
    throw new Error('invalid_mnemonic_word_count');
  }

  const keyPair = await mnemonicToPrivateKey(words);
  const wallet = walletVersion === 'v5r1'
    ? WalletContractV5R1.create({
      workchain,
      publicKey: keyPair.publicKey,
      walletId: {
        networkGlobalId: network === 'testnet' ? -3 : -239,
        context: {
          walletVersion: 'v5r1',
          workchain,
          subwalletNumber
        }
      }
    })
    : WalletContractV4.create({
      workchain,
      publicKey: keyPair.publicKey
    });

  cachedWalletContext = {
    wallet,
    keyPair,
    address: wallet.address,
    walletVersion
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

const isWalletNotInitializedError = (error) => {
  const responseError = error?.response?.data?.error;
  const text = [
    error?.message,
    typeof responseError === 'string' ? responseError : '',
    error?.response?.statusText
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return text.includes('failed to unpack account state') ||
    text.includes('cannot apply external message to current state') ||
    text.includes('account_state');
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
  const { wallet, keyPair, address, walletVersion } = await getWalletContext();
  const walletContract = client.open(wallet);
  const seqno = await walletContract.getSeqno();

  try {
    if (walletVersion === 'v5r1') {
      await walletContract.sendTransfer({
        seqno,
        secretKey: keyPair.secretKey,
        authType: 'external',
        sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
        messages: [
          internal({
            to: destination,
            value: amountNano,
            bounce: false
          })
        ]
      });
    } else {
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
    }
  } catch (error) {
    if (isWalletNotInitializedError(error)) {
      const err = new Error('wallet_not_initialized');
      err.code = 'WALLET_NOT_INITIALIZED';
      err.details = 'Treasury wallet not initialized on-chain. Send 0.1+ TON to activate it first.';
      err.cause = error;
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
    walletVersion,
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

export const getTreasuryPrecheck = async () => {
  const config = getToncenterConfig();
  const mode = process.env.TON_PAYOUT_MODE || 'manual';
  const configError = getToncenterConfigError();

  const result = {
    mode,
    network: config.network,
    walletVersion: config.walletVersion,
    subwalletNumber: config.subwalletNumber,
    endpoint: config.endpoint,
    configured: !configError,
    configError,
    expectedWallet: config.treasuryWallet || null,
    derivedWallet: null,
    walletMatch: null,
    walletState: null,
    walletActivated: false,
    balanceNano: null,
    balanceTon: null,
    seqno: null,
    ready: false,
    reason: null
  };

  if (mode !== 'auto') {
    result.reason = 'payout_mode_not_auto';
    return result;
  }

  if (configError) {
    result.reason = configError;
    return result;
  }

  try {
    const derivedWallet = await getTreasuryWalletAddress();
    result.derivedWallet = derivedWallet;

    const expected = normalizeAddress(config.treasuryWallet);
    const derived = normalizeAddress(derivedWallet);

    if (config.treasuryWallet) {
      result.walletMatch = expected === derived;
      if (!result.walletMatch) {
        result.reason = 'wallet_mismatch';
        return result;
      }
    } else {
      result.walletMatch = true;
    }

    const client = getTonClient();
    const walletAddress = Address.parse(derivedWallet);
    const state = await client.getContractState(walletAddress);

    result.walletState = state?.state || 'unknown';
    result.walletActivated = result.walletState === 'active';
    result.balanceNano = state?.balance?.toString?.() || null;
    result.balanceTon = result.balanceNano ? formatNanoToTon(result.balanceNano) : null;

    if (!result.walletActivated) {
      result.reason = 'wallet_not_initialized';
      return result;
    }

    try {
      const { wallet } = await getWalletContext();
      const walletContract = client.open(wallet);
      result.seqno = await walletContract.getSeqno();
    } catch {
      result.seqno = null;
    }

    result.ready = true;
    result.reason = 'ok';
    return result;
  } catch (error) {
    result.reason = 'precheck_failed';
    result.error = error.message;
    return result;
  }
};
