// The networks balances can be read on: [CoinStats id, EVM chain number, name]. Shared by the
// server and the page. Only these fixed ids are ever sent to CoinStats.
const net = ([id, evmId, name]) => ({ id, evmId, name });

/** Read on every EVM wallet check. */
export const POPULAR = [
  ['ethereum', 1, 'Ethereum'], ['binancesmartchain', 56, 'BNB Smart Chain'], ['base-wallet', 8453, 'Base'], ['polygon-wallet', 137, 'Polygon'],
  ['arbitrum-wallet', 42161, 'Arbitrum'], ['avalanche-wallet', 43114, 'Avalanche'], ['optimism-wallet', 10, 'Optimism'],
].map(net);

/** Offered under "Check another network", and read when the wallet is on one of them. */
export const OTHERS = [
  ['abstract-wallet', 2741, 'Abstract'], ['ape-wallet', 33139, 'ApeChain'], ['arbitrum-nova-wallet', 42170, 'Arbitrum Nova'], ['aurora-wallet', 1313161554, 'Aurora'],
  ['beam-wallet', 4337, 'Beam'], ['berachain-wallet', 80094, 'Berachain'], ['bitlayer-wallet', 200901, 'Bitlayer'], ['bob-wallet', 60808, 'BOB'], ['boba-wallet', 288, 'Boba'],
  ['bsquared-wallet', 223, 'BSquared'], ['canto-wallet', 7700, 'Canto'], ['celo-wallet', 42220, 'Celo'], ['core-wallet', 1116, 'Core'], ['cronos-wallet', 25, 'Cronos'],
  ['ethereum_classic', 61, 'Ethereum Classic'], ['flare-wallet', 14, 'Flare'], ['fraxtal-wallet', 252, 'Fraxtal'], ['gnosis-chain', 100, 'Gnosis'],
  ['hyperevm-wallet', 999, 'HyperEVM'], ['immutable-wallet', 13371, 'Immutable'], ['ink-wallet', 57073, 'Ink'], ['katana-wallet', 747474, 'Katana'],
  ['kava-wallet', 2222, 'Kava'], ['kcc-wallet', 321, 'KCC'], ['klaytn-wallet', 8217, 'Klaytn (Kaia)'], ['linea-wallet', 59144, 'Linea'], ['manta-wallet', 169, 'Manta Pacific'],
  ['mantle-wallet', 5000, 'Mantle'], ['merlin-wallet', 4200, 'Merlin'], ['metis-wallet', 1088, 'Metis'], ['mode-wallet', 34443, 'Mode'], ['monad-wallet', 143, 'Monad'],
  ['opbnb-wallet', 204, 'opBNB'], ['plasma-wallet', 9745, 'Plasma'], ['plume-wallet', 98866, 'Plume'], ['pulsechain-wallet', 369, 'PulseChain'],
  ['ronin-wallet', 2020, 'Ronin'], ['rootstock-wallet', 30, 'Rootstock'], ['scroll-wallet', 534352, 'Scroll'], ['sei-evm-wallet', 1329, 'Sei'],
  ['soneium-wallet', 1868, 'Soneium'], ['sonic-wallet', 146, 'Sonic'], ['story-wallet', 1514, 'Story'], ['taiko-wallet', 167000, 'Taiko'],
  ['unichain-wallet', 130, 'Unichain'], ['worldchain-wallet', 480, 'World Chain'], ['xdc-wallet', 50, 'XDC'], ['zircuit-wallet', 48900, 'Zircuit'],
  ['zksync-era-wallet', 324, 'zkSync Era'], ['zora-wallet', 7777777, 'Zora'],
  ['dymension-evm-wallet', 1100, 'Dymension EVM'], ['flow-wallet', 747, 'Flow EVM'], ['megaeth-wallet', 4326, 'MegaETH'], ['orderly-wallet', 291, 'Orderly'], ['robinhood-wallet', 4663, 'Robinhood Chain'],
].map(net);

/** The one network of the other wallet types. */
export const SINGLE = { solana: { id: 'solana', name: 'Solana' }, bitcoin: { id: 'bitcoin', name: 'Bitcoin' }, tron: { id: 'tron', name: 'Tron' } };

export const EVM = [...POPULAR, ...OTHERS];
export const network = (id) => [...EVM, ...Object.values(SINGLE)].find((n) => n.id === id);
/** The entry for the number an EVM wallet reports, such as "0x89". */
export const byChainNumber = (value) => EVM.find((n) => n.evmId === Number(value));
