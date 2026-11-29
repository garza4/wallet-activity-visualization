import type { AddressRef, InternalTransaction, WalletTransaction } from '../src/types.js';
import type { ChainInfo } from './chains.js';
import {
  isRecord,
  mapInternal,
  mapParty,
  mapTokenTransfer,
  mapTransaction,
  parseWalletQuery,
  pickEnsAddress,
  readPage,
  type PageCursor,
} from './mapActivity.js';

const PAGE_SIZE = '50';
const REQUEST_TIMEOUT_MS = 20_000;
const ENS_API = 'https://eth.blockscout.com/api/v2/search';

export class IndexError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IndexError';
  }
}

export type ActivityCursors = {
  transactions: PageCursor | null;
  tokens: PageCursor | null;
  internals: PageCursor | null;
};

export type LoadedActivity = {
  wallet: AddressRef;
  transactions: WalletTransaction[];
  internalTransactions: InternalTransaction[];
  cursors: ActivityCursors;
  warnings: string[];
};

export async function loadActivity(chain: ChainInfo, query: string, signal: AbortSignal): Promise<LoadedActivity> {
  const walletAddress = await resolveQuery(query, signal);
  const warnings: string[] = [];
  const [label, native, tokens, internals] = await Promise.all([
    loadLabel(chain, walletAddress, signal),
    collectTransactions(chain, walletAddress, null, signal, 4, 30),
    collectTokens(chain, walletAddress, null, signal, 1, 50),
    collectInternals(chain, walletAddress, null, signal, 1, 50),
  ]);
  note(warnings, native.warning);
  note(warnings, tokens.warning);
  note(warnings, internals.warning);
  if (native.warning && tokens.warning && internals.warning) {
    throw new IndexError(native.warning);
  }
  return {
    wallet: label,
    transactions: mergeTransactions(native.rows, tokens.rows),
    internalTransactions: internals.rows,
    cursors: {
      transactions: native.cursor,
      tokens: tokens.cursor,
      internals: internals.cursor,
    },
    warnings,
  };
}

export async function loadEarlier(
  chain: ChainInfo,
  walletAddress: string,
  cursors: ActivityCursors,
  signal: AbortSignal,
): Promise<Omit<LoadedActivity, 'wallet'>> {
  const warnings: string[] = [];
  const [native, tokens, internals] = await Promise.all([
    cursors.transactions
      ? collectTransactions(chain, walletAddress, cursors.transactions, signal, 3, 20)
      : empty<WalletTransaction>(null),
    cursors.tokens ? collectTokens(chain, walletAddress, cursors.tokens, signal, 1, 50) : empty<WalletTransaction>(null),
    cursors.internals
      ? collectInternals(chain, walletAddress, cursors.internals, signal, 1, 50)
      : empty<InternalTransaction>(null),
  ]);
  note(warnings, native.warning);
  note(warnings, tokens.warning);
  note(warnings, internals.warning);
  if (!native.rows.length && !tokens.rows.length && !internals.rows.length && warnings.length === 0) {
    warnings.push('No earlier value transfers on this page.');
  }
  return {
    transactions: mergeTransactions(native.rows, tokens.rows),
    internalTransactions: internals.rows,
    cursors: {
      transactions: cursors.transactions ? native.cursor : null,
      tokens: cursors.tokens ? tokens.cursor : null,
      internals: cursors.internals ? internals.cursor : null,
    },
    warnings,
  };
}

export function mergeTransactions(
  current: readonly WalletTransaction[],
  extra: readonly WalletTransaction[],
): WalletTransaction[] {
  const seen = new Set(current.map(transactionKey));
  const merged = [...current];
  for (const tx of extra) {
    const key = transactionKey(tx);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(tx);
  }
  return merged;
}

export function mergeInternals(
  current: readonly InternalTransaction[],
  extra: readonly InternalTransaction[],
): InternalTransaction[] {
  const seen = new Set(current.map(internalKey));
  const merged = [...current];
  for (const tx of extra) {
    const key = internalKey(tx);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(tx);
  }
  return merged;
}

async function resolveQuery(query: string, signal: AbortSignal): Promise<string> {
  const parsed = parseWalletQuery(query);
  if (parsed.kind === 'invalid') throw new IndexError('Enter a 0x address or an ENS name.');
  if (parsed.kind === 'address') return parsed.address;
  const url = new URL(ENS_API);
  url.searchParams.set('q', parsed.name);
  const body = await fetchJson(url, signal);
  const address = pickEnsAddress(isRecord(body) ? body.items : null, parsed.name);
  if (!address) throw new IndexError(`No ENS name matched ${parsed.name}.`);
  return address;
}

async function loadLabel(chain: ChainInfo, address: string, signal: AbortSignal): Promise<AddressRef> {
  try {
    const response = await fetch(chain.api + `/addresses/${address}`, {
      signal: limited(signal),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { address };
    const body: unknown = await response.json();
    return mapParty(body) ?? { address };
  } catch (error) {
    if (isAbort(error)) throw error;
    return { address };
  }
}

type Batch<T> = { rows: T[]; cursor: PageCursor | null; warning?: string };

function empty<T>(cursor: PageCursor | null): Batch<T> {
  return { rows: [], cursor };
}

async function collectTransactions(
  chain: ChainInfo,
  wallet: string,
  start: PageCursor | null,
  signal: AbortSignal,
  maxPages: number,
  stopAt: number,
): Promise<Batch<WalletTransaction>> {
  return collectRows(
    (cursor) => listUrl(chain, `addresses/${wallet}/transactions`, { items_count: PAGE_SIZE }, cursor),
    (raw) => mapTransaction(raw, wallet, chain.symbol),
    start,
    signal,
    maxPages,
    stopAt,
  );
}

async function collectTokens(
  chain: ChainInfo,
  wallet: string,
  start: PageCursor | null,
  signal: AbortSignal,
  maxPages: number,
  stopAt: number,
): Promise<Batch<WalletTransaction>> {
  return collectRows(
    (cursor) =>
      listUrl(chain, `addresses/${wallet}/token-transfers`, { type: 'ERC-20', items_count: PAGE_SIZE }, cursor),
    (raw) => mapTokenTransfer(raw, wallet),
    start,
    signal,
    maxPages,
    stopAt,
  );
}

async function collectInternals(
  chain: ChainInfo,
  wallet: string,
  start: PageCursor | null,
  signal: AbortSignal,
  maxPages: number,
  stopAt: number,
): Promise<Batch<InternalTransaction>> {
  return collectRows(
    (cursor) =>
      listUrl(
        chain,
        `addresses/${wallet}/internal-transactions`,
        { include_zero_value: 'false', items_count: PAGE_SIZE },
        cursor,
      ),
    (raw) => mapInternal(raw, wallet, chain.symbol),
    start,
    signal,
    maxPages,
    stopAt,
  );
}

async function collectRows<T>(
  urlFor: (cursor: PageCursor | null) => URL,
  mapRow: (raw: unknown) => T | null,
  start: PageCursor | null,
  signal: AbortSignal,
  maxPages: number,
  stopAt: number,
): Promise<Batch<T>> {
  const rows: T[] = [];
  let cursor = start;
  for (let page = 0; page < maxPages; page += 1) {
    let body: unknown;
    try {
      body = await fetchJson(urlFor(cursor), signal);
    } catch (error) {
      if (isAbort(error)) throw error;
      return { rows, cursor, warning: messageOf(error) };
    }
    const parsed = readPage(body);
    if (!parsed) return { rows, cursor, warning: 'The activity index returned an unexpected response.' };
    for (const item of parsed.items) {
      const row = mapRow(item);
      if (row) rows.push(row);
    }
    cursor = parsed.next;
    if (!cursor || rows.length >= stopAt) break;
  }
  return { rows, cursor };
}

function listUrl(chain: ChainInfo, path: string, query: Record<string, string>, cursor: PageCursor | null): URL {
  const url = new URL(`${chain.api}/${path}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  if (cursor) {
    for (const [key, value] of Object.entries(cursor)) url.searchParams.set(key, value);
  }
  return url;
}

async function fetchJson(url: URL, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal: limited(signal), headers: { Accept: 'application/json' } });
  } catch (error) {
    if (isAbort(error)) throw error;
    if (isTimeout(error)) throw new IndexError('The activity index took too long to answer. Try again.');
    throw new IndexError('The activity index could not be reached.');
  }
  if (response.status === 404) return { items: [], next_page_params: null };
  if (response.status === 429) {
    throw new IndexError('The activity index rate limit was reached. Wait a moment and try again.');
  }
  if (!response.ok) throw new IndexError('The activity index returned an error. Try again.');
  return response.json();
}

function limited(signal: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
  }
  return signal;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function isTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

function messageOf(error: unknown): string {
  if (error instanceof IndexError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Could not load activity for that address.';
}

function note(warnings: string[], warning: string | undefined): void {
  if (warning && !warnings.includes(warning)) warnings.push(warning);
}

function transactionKey(tx: WalletTransaction): string {
  return tx.logIndex != null ? `${tx.hash}:${tx.logIndex}` : tx.hash;
}

function internalKey(tx: InternalTransaction): string {
  return tx.id ?? `${tx.parentHash}:${tx.traceAddress.join('.')}`;
}
