/**
 * An address on a chain. `label` is a name you already know (ENS, exchange, app).
 * The library does not look names up.
 */
export type AddressRef = {
  address: string;
  label?: string;
};

/**
 * A moved amount in human units, not wei. `amount` is a decimal string so large
 * token values are not rounded by binary floating point before they reach the chart.
 */
export type AssetAmount = {
  symbol: string;
  amount: string;
  decimals?: number;
  /** Token contract. Omit for the chain's native asset. */
  contractAddress?: string;
  /** Illustrative or oracle value in USD. Used only to scale mark thickness. */
  usdValue?: number;
};

/**
 * Direction is relative to the watched wallet.
 * `routed` is a move inside the wallet's activity whose endpoints are both other addresses.
 */
export type TransferDirection = 'in' | 'out' | 'self' | 'routed';

export type TxStatus = 'success' | 'failed' | 'pending';

/**
 * One economic leg: a native value transfer or a token transfer.
 * Several legs can share a `hash`; set `logIndex` so each one has its own id.
 * `timestamp` may be unix seconds or unix milliseconds.
 */
export type WalletTransaction = {
  hash: string;
  timestamp: number;
  blockNumber?: number;
  from: AddressRef;
  /** `null` when the transaction creates a contract. */
  to: AddressRef | null;
  direction: TransferDirection;
  asset: AssetAmount;
  fee?: AssetAmount;
  status?: TxStatus;
  method?: string;
  logIndex?: number;
};

export type InternalCallType =
  | 'call'
  | 'delegatecall'
  | 'staticcall'
  | 'create'
  | 'create2'
  | 'selfdestruct'
  | 'reward';

/**
 * A trace-level call inside a transaction (what explorers list as an internal transaction).
 * Source, destination, time, and asset follow the same shape as {@link WalletTransaction}.
 * `timestamp` may be unix seconds or unix milliseconds and is usually the parent transaction's time.
 */
export type InternalTransaction = {
  /** Stable id. Defaults to `${parentHash}:${traceAddress.join('.')}` when omitted. */
  id?: string;
  parentHash: string;
  timestamp: number;
  /** Trace path from the parent call, for example `[0, 1]`. */
  traceAddress: number[];
  callType: InternalCallType;
  from: AddressRef;
  to: AddressRef | null;
  direction: TransferDirection;
  asset: AssetAmount;
  success?: boolean;
  gasUsed?: number;
};

export type DetailLink = 'tx' | 'parentTx' | 'address';

export type DetailField = {
  label: string;
  value: string;
  copyValue?: string;
  link?: DetailLink;
  address?: string;
};

/** A transfer or internal call, ready to place on a time axis. `timestamp` is unix milliseconds. */
export type FlowItem = {
  id: string;
  kind: 'transaction' | 'internal';
  timestamp: number;
  from: AddressRef;
  to: AddressRef | null;
  direction: TransferDirection;
  asset: AssetAmount;
  failed: boolean;
  hash: string;
  parentHash?: string;
  callType?: InternalCallType;
  ariaLabel: string;
  /** Short secondary line for the ledger. */
  meta: string;
  details: DetailField[];
};

export type ActivitySelection = {
  id: string;
  kind: 'transaction' | 'internal';
  hash: string;
  parentHash?: string;
};

export type ThemeName = 'dark' | 'light';

export type DirectionFilter = 'all' | TransferDirection;
