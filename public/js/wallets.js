// Finds the wallet extensions in this browser and talks to the one the visitor picks.
// EVM: EIP-6963, with window.ethereum as the fallback. Solana: the Wallet Standard, then
// the providers some wallets put on the page.

const safeIcon = (icon) => (typeof icon === 'string' && /^data:image\//i.test(icon.trim()) ? icon.trim() : null);

export function watchWallets(win = window) {
  const announced = new Map();
  const standard = new Map();
  win.addEventListener('eip6963:announceProvider', (event) => {
    const { info, provider } = event.detail || {};
    if (info?.name && provider?.request) announced.set(info.rdns || info.uuid || info.name, { name: String(info.name), icon: safeIcon(info.icon), provider });
  });
  const registry = {
    register: (...wallets) => {
      for (const w of wallets) if (w?.features?.['standard:connect'] && w.features['solana:signMessage']) standard.set(w.name, w);
      return () => {};
    },
  };
  win.addEventListener('wallet-standard:register-wallet', (event) => event.detail?.(registry));
  const ask = () => {
    win.dispatchEvent(new Event('eip6963:requestProvider'));
    win.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: registry }));
  };
  ask();

  function evm() {
    if (announced.size) return [...announced.values()].map((w) => evmWallet(w.name, w.icon, w.provider));
    const provider = win.ethereum;
    return provider?.request ? [evmWallet(provider.isMetaMask ? 'MetaMask' : 'Browser wallet', null, provider)] : [];
  }

  function solana() {
    const found = [...standard.values()].map(standardWallet);
    const names = new Set(found.map((w) => w.name.toLowerCase()));
    const seen = new Set();
    const known = [
      ['Phantom', win.phantom?.solana],
      ['Solflare', win.solflare],
      ['Backpack', win.backpack?.solana || win.backpack],
      ['Solana wallet', win.solana],
    ];
    for (const [name, provider] of known) {
      if (!provider?.connect || !provider.signMessage || seen.has(provider)) continue;
      seen.add(provider);
      // The unnamed provider is only used when nothing else was found.
      if (names.has(name.toLowerCase()) || (name === 'Solana wallet' && (found.length || names.size))) continue;
      names.add(name.toLowerCase());
      found.push(legacyWallet(name, provider));
    }
    return found;
  }

  const qorechain = () => (win.qorex?.native?.signArbitrary ? [qoreWallet(win.qorex.native)] : []);
  const kinds = { evm, solana, qorechain, bitcoin: () => bitcoinWallets(win), tron: () => tronWallets(win) };

  return { list: (kind) => kinds[kind](), ask };
}

const locked = () => Object.assign(new Error('locked'), { walletProblem: 'locked' });
const hex = (text) => `0x${Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('')}`;
const base64 = (bytes) => btoa(String.fromCharCode(...bytes));

// Each wallet: connect() gives { addresses, sign(message, address) }.
function evmWallet(name, icon, provider) {
  return {
    kind: 'evm',
    name,
    icon,
    async connect() {
      const addresses = await provider.request({ method: 'eth_requestAccounts' });
      if (!addresses?.length) throw locked();
      // Only a number, used to choose which of our own networks to read.
      const chainId = await provider.request({ method: 'eth_chainId' }).then((v) => (Number.isSafeInteger(Number(v)) ? Number(v) : undefined), () => undefined);
      return { addresses, chainId, sign: (message, address) => provider.request({ method: 'personal_sign', params: [hex(message), address] }) };
    },
  };
}

function standardWallet(wallet) {
  return {
    kind: 'solana',
    name: String(wallet.name),
    icon: safeIcon(wallet.icon),
    async connect() {
      const result = await wallet.features['standard:connect'].connect();
      const accounts = result?.accounts?.length ? result.accounts : wallet.accounts;
      if (!accounts?.length) throw locked();
      return {
        addresses: accounts.map((a) => a.address),
        async sign(message, address) {
          const account = accounts.find((a) => a.address === address);
          const [signed] = await wallet.features['solana:signMessage'].signMessage({ account, message: new TextEncoder().encode(message) });
          return base64(signed.signature);
        },
      };
    },
  };
}

function legacyWallet(name, provider) {
  return {
    kind: 'solana',
    name,
    icon: null,
    async connect() {
      const connected = await provider.connect();
      const key = connected?.publicKey || provider.publicKey;
      if (!key) throw locked();
      return {
        addresses: [String(key)],
        async sign(message) {
          const signed = await provider.signMessage(new TextEncoder().encode(message), 'utf8');
          return base64(signed.signature || signed);
        },
      };
    },
  };
}

// QoreX signs for its qor1 address through window.qorex.native (Keplr-style).
const QORE_CHAIN = 'qorechain-vladi';
function qoreWallet(native) {
  return {
    kind: 'qorechain',
    name: 'QoreX',
    icon: null,
    async connect() {
      await native.enable(QORE_CHAIN);
      const key = await native.getKey(QORE_CHAIN);
      if (!key?.bech32Address) throw locked();
      return {
        addresses: [key.bech32Address],
        async sign(message, address) {
          const signed = await native.signArbitrary(QORE_CHAIN, address, message);
          const classical = signed.classical || { keyType: key.algo, publicKey: signed.pub_key?.value, signature: signed.signature };
          // Only the classical half is sent: it is what proves control of the account's key.
          return JSON.stringify({ keyType: classical.keyType, publicKey: classical.publicKey, signature: classical.signature });
        },
      };
    },
  };
}

// Bitcoin wallets each have their own provider.
const refused = (answer) => {
  const error = answer?.error || answer;
  return Object.assign(new Error(String(error?.message || 'The wallet did not respond.')), { code: error?.code === -32000 ? 4001 : error?.code });
};

/** Xverse and Leather answer { result } or { error }, or throw the same shape. */
async function ask(provider, method, params) {
  let answer;
  try {
    answer = await provider.request(method, params);
  } catch (error) {
    throw refused(error);
  }
  if (answer?.error) throw refused(answer);
  return answer?.result ?? answer;
}

function bitcoinWallet(name, connect) {
  return { kind: 'bitcoin', name, icon: null, connect };
}

/** Unisat and OKX share one shape. */
const simpleBitcoin = (name, provider) =>
  bitcoinWallet(name, async () => {
    const answer = await (provider.requestAccounts ? provider.requestAccounts() : provider.connect());
    const addresses = Array.isArray(answer) ? answer : [answer?.address].filter(Boolean);
    if (!addresses.length) throw locked();
    return { addresses, sign: (message) => provider.signMessage(message, 'ecdsa') };
  });

function bitcoinWallets(win) {
  const found = [];
  if (win.unisat?.signMessage) found.push(simpleBitcoin('Unisat', win.unisat));
  if (win.okxwallet?.bitcoin?.signMessage) found.push(simpleBitcoin('OKX Wallet', win.okxwallet.bitcoin));
  const xverse = win.XverseProviders?.BitcoinProvider;
  if (xverse?.request) {
    found.push(bitcoinWallet('Xverse', async () => {
      const result = await ask(xverse, 'getAccounts', { purposes: ['payment'], message: 'HoldProof wants to see your Bitcoin payment address.' });
      const list = Array.isArray(result) ? result : result?.addresses || [];
      const addresses = list.filter((a) => !a.purpose || a.purpose === 'payment').map((a) => a.address);
      if (!addresses.length) throw locked();
      return { addresses, sign: async (message, address) => (await ask(xverse, 'signMessage', { address, message })).signature };
    }));
  }
  if (win.LeatherProvider?.request) {
    found.push(bitcoinWallet('Leather', async () => {
      const result = await ask(win.LeatherProvider, 'getAddresses');
      const list = (result?.addresses || []).filter((a) => a.type === 'p2wpkh' || a.type === 'p2tr');
      if (!list.length) throw locked();
      return {
        addresses: list.map((a) => a.address),
        async sign(message, address) {
          const paymentType = list.find((a) => a.address === address).type;
          return (await ask(win.LeatherProvider, 'signMessage', { message, paymentType })).signature;
        },
      };
    }));
  }
  return found;
}

function tronWallets(win) {
  const link = win.tronLink;
  if (!link?.request) return [];
  return [{
    kind: 'tron',
    name: 'TronLink',
    icon: null,
    async connect() {
      const answer = await link.request({ method: 'tron_requestAccounts' });
      if (answer?.code === 4000) throw Object.assign(new Error('request pending'), { code: -32002 });
      if (answer?.code === 4001) throw Object.assign(new Error('rejected'), { code: 4001 });
      const web = link.tronWeb || win.tronWeb;
      const address = web?.defaultAddress?.base58;
      if (!address) throw locked();
      return { addresses: [address], sign: (message) => web.trx.signMessageV2(message) };
    },
  }];
}

/** A plain message for what went wrong in the wallet. */
export function walletProblem(error, name) {
  const text = String(error?.message || '');
  if (error?.walletProblem === 'locked' || /\b(?:locked|unlock)\b/i.test(text)) return `${name} is locked. Unlock it in the extension, then try again.`;
  if (error?.code === -32002 || /already (?:pending|processing)|request[^.]*pending/i.test(text)) return `A request is already waiting in ${name}. Open the wallet, finish or close it, then try again.`;
  if (error?.code === 4001 || /reject|denied|cancel|declin/i.test(text)) return `You rejected the request in ${name}.`;
  return text || `${name} did not respond.`;
}
