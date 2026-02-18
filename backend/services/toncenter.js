import { mnemonicToPrivateKey } from '@ton/crypto';
import { Address, internal, TonClient, WalletContractV4, toNano } from '@ton/ton';

const DEFAULT_MAINNET_ENDPOINT = 'https://toncenter.com/api/v2/jsonRPC';
const DEFAULT_TESTNET_ENDPOINT = 'https://testnet.toncenter.com/api/v2/jsonRPC';

let cachedClient = null;
let cachedKeyPair = null;
let cachedWallet = null;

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

const getClient = () => {
  if (cachedClient) return cachedClient;
  const { endpoint, apiKey } = getToncenterConfig();
  cachedClient = new TonClient({ endpoint, apiKey });
  return cachedClient;
};

const getWallet = async () => {
  if (cachedWallet && cachedKeyPair) {
    return { wallet: cachedWallet, keyPair: cachedKeyPair };
  }

  const { mnemonic } = getToncenterConfig();
  const words = mnemonic.split(' ').map((word) => word.trim()).filter(Boolean);
  if (words.length < 12) {
    throw new Error('TON treasury mnemonic not configured');
  }

  const keyPair = await mnemonicToPrivateKey(words);
  const wallet = WalletContractV4.create({ publicKey: keyPair.publicKey, workchain: 0 });

  cachedKeyPair = keyPair;
  cachedWallet = wallet;

  return { wallet, keyPair };
};

export const sendTonTransfer = async ({ toAddress, amountTon }) => {
  const client = getClient();
  const { wallet, keyPair } = await getWallet();

  const destination = Address.parse(toAddress);
  const value = toNano(String(amountTon));

  const contract = client.open(wallet);
  const seqno = await contract.getSeqno();

  await contract.sendTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({
        to: destination,
        value,
        bounce: false
      })
    ]
  });

  return {
    ok: true,
    seqno,
    walletAddress: wallet.address.toString()
  };
};

export const getTreasuryWalletAddress = async () => {
  const { wallet } = await getWallet();
  return wallet.address.toString();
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
  if (walletAddress !== treasuryWallet) {
    return { ok: false, reason: 'wallet_mismatch', walletAddress };
  }

  return { ok: true, walletAddress };
};
