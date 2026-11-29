export type ChainInfo = {
  id: string;
  name: string;
  /** Native coin symbol on this chain. */
  symbol: string;
  /** Blockscout site origin, used for transaction and address links. */
  explorer: string;
  /** Blockscout API v2 origin, without a trailing slash. */
  api: string;
};

/** Public Blockscout instances that answer without an API key and allow browser requests. */
export const CHAINS: readonly ChainInfo[] = [
  {
    id: 'eth',
    name: 'Ethereum',
    symbol: 'ETH',
    explorer: 'https://eth.blockscout.com',
    api: 'https://eth.blockscout.com/api/v2',
  },
  {
    id: 'optimism',
    name: 'Optimism',
    symbol: 'ETH',
    explorer: 'https://optimism.blockscout.com',
    api: 'https://optimism.blockscout.com/api/v2',
  },
  {
    id: 'scroll',
    name: 'Scroll',
    symbol: 'ETH',
    explorer: 'https://scroll.blockscout.com',
    api: 'https://scroll.blockscout.com/api/v2',
  },
  {
    id: 'unichain',
    name: 'Unichain',
    symbol: 'ETH',
    explorer: 'https://unichain.blockscout.com',
    api: 'https://unichain.blockscout.com/api/v2',
  },
  {
    id: 'zksync',
    name: 'zkSync',
    symbol: 'ETH',
    explorer: 'https://zksync.blockscout.com',
    api: 'https://zksync.blockscout.com/api/v2',
  },
];

export function chainById(id: string | null | undefined): ChainInfo {
  return CHAINS.find((chain) => chain.id === id) ?? CHAINS[0];
}
