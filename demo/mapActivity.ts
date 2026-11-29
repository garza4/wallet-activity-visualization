import { inferDirection } from '../src/direction.js';
import type { AddressRef, InternalCallType, InternalTransaction, WalletTransaction } from '../src/types.js';
import { fromUnits, isZeroUnits } from './units.js';

const CALL_TYPES = new Set<InternalCallType>([
  'call',
  'delegatecall',
  'staticcall',
  'create',
  'create2',
  'selfdestruct',
  'reward',
]);

export type PageCursor = Record<string, string>;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseWalletQuery(
  input: string,
): { kind: 'address'; address: string } | { kind: 'name'; name: string } | { kind: 'invalid' } {
  const text = input.trim();
  const address = text.match(/0x[0-9a-fA-F]{40}/);
  if (address) return { kind: 'address', address: address[0] };
  const name = text.match(/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.eth/i);
  if (name) return { kind: 'name', name: name[0] };
  return { kind: 'invalid' };
}

/** Pick the address whose ENS name equals `query` from a Blockscout search payload. */
export function pickEnsAddress(items: unknown, query: string): string | null {
  if (!Array.isArray(items)) return null;
  const want = query.trim().toLowerCase();
  for (const item of items) {
    if (!isRecord(item)) continue;
    const ensInfo = isRecord(item.ens_info) ? item.ens_info.name : undefined;
    const candidates = [ensInfo, item.name];
    const matched = candidates.some((candidate) => typeof candidate === 'string' && candidate.toLowerCase() === want);
    const hash = item.address_hash;
    if (matched && typeof hash === 'string' && /^0x[0-9a-fA-F]{40}$/.test(hash)) return hash;
  }
  return null;
}

export function readPage(payload: unknown): { items: unknown[]; next: PageCursor | null } | null {
  if (!isRecord(payload) || !Array.isArray(payload.items)) return null;
  return { items: payload.items, next: cursorOf(payload.next_page_params) };
}

export function cursorOf(value: unknown): PageCursor | null {
  if (!isRecord(value)) return null;
  const cursor: PageCursor = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') {
      cursor[key] = String(entry);
    }
  }
  return Object.keys(cursor).length > 0 ? cursor : null;
}

export function mapParty(value: unknown): AddressRef | null {
  if (!isRecord(value) || typeof value.hash !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value.hash)) return null;
  const label = partyLabel(value);
  return label ? { address: value.hash, label } : { address: value.hash };
}

function partyLabel(value: Record<string, unknown>): string | undefined {
  if (typeof value.ens_domain_name === 'string' && value.ens_domain_name.trim()) return value.ens_domain_name.trim();
  if (typeof value.name === 'string' && value.name.trim()) return value.name.trim();
  const metadata = isRecord(value.metadata) ? value.metadata.tags : undefined;
  if (Array.isArray(metadata)) {
    for (const tag of metadata) {
      if (isRecord(tag) && tag.tagType === 'name' && typeof tag.name === 'string' && tag.name.trim()) return tag.name.trim();
    }
  }
  if (Array.isArray(value.public_tags)) {
    for (const tag of value.public_tags) {
      if (isRecord(tag) && typeof tag.display_name === 'string' && tag.display_name.trim()) return tag.display_name.trim();
    }
  }
  return undefined;
}

export function mapTransaction(raw: unknown, wallet: string, nativeSymbol: string): WalletTransaction | null {
  if (!isRecord(raw) || typeof raw.hash !== 'string' || typeof raw.value !== 'string') return null;
  if (isZeroUnits(raw.value)) return null;
  const from = mapParty(raw.from);
  if (!from) return null;
  const created = mapParty(raw.created_contract);
  const to = mapParty(raw.to) ?? created;
  const amount = fromUnits(raw.value, 18);
  const timestamp = timestampMs(raw.timestamp);
  if (!amount || timestamp == null) return null;
  const status = txStatus(raw.status);
  const fee = feeOf(raw.fee, nativeSymbol, raw.exchange_rate, raw.historic_exchange_rate);
  return {
    hash: raw.hash,
    timestamp,
    blockNumber: integerOf(raw.block_number) ?? undefined,
    from,
    to: raw.to == null && created == null ? null : to,
    direction: inferDirection(wallet, from.address, to?.address ?? null),
    asset: {
      symbol: nativeSymbol,
      amount,
      usdValue: usdOf(amount, raw.historic_exchange_rate ?? raw.exchange_rate),
    },
    fee,
    status,
    method: methodOf(raw),
  };
}

export function mapTokenTransfer(raw: unknown, wallet: string): WalletTransaction | null {
  if (!isRecord(raw) || typeof raw.transaction_hash !== 'string') return null;
  const token = isRecord(raw.token) ? raw.token : null;
  const tokenType = typeof raw.token_type === 'string' ? raw.token_type : token?.type;
  if (tokenType != null && tokenType !== 'ERC-20') return null;
  const total = isRecord(raw.total) ? raw.total : null;
  if (!total || typeof total.value !== 'string' || isZeroUnits(total.value)) return null;
  const decimals = integerOf(total.decimals) ?? (token ? integerOf(token.decimals) : null);
  if (decimals == null || decimals < 0 || decimals > 36) return null;
  const from = mapParty(raw.from);
  if (!from) return null;
  const to = mapParty(raw.to);
  const amount = fromUnits(total.value, decimals);
  const timestamp = timestampMs(raw.timestamp);
  if (!amount || timestamp == null) return null;
  const symbol = token && typeof token.symbol === 'string' && token.symbol.trim() ? token.symbol.trim() : 'TOKEN';
  const contractAddress = token && typeof token.address_hash === 'string' ? token.address_hash : undefined;
  return {
    hash: raw.transaction_hash,
    timestamp,
    blockNumber: integerOf(raw.block_number) ?? undefined,
    logIndex: integerOf(raw.log_index) ?? undefined,
    from,
    to,
    direction: inferDirection(wallet, from.address, to?.address ?? null),
    asset: {
      symbol,
      amount,
      decimals,
      contractAddress,
      usdValue: usdOf(amount, token?.exchange_rate),
    },
    status: 'success',
    method: methodOf(raw) ?? 'transfer',
  };
}

export function mapInternal(raw: unknown, wallet: string, nativeSymbol: string): InternalTransaction | null {
  if (!isRecord(raw) || typeof raw.transaction_hash !== 'string' || typeof raw.value !== 'string') return null;
  if (isZeroUnits(raw.value)) return null;
  const callType = callTypeOf(raw.type);
  if (!callType) return null;
  const from = mapParty(raw.from);
  if (!from) return null;
  const destination = mapParty(raw.to) ?? mapParty(raw.created_contract);
  const amount = fromUnits(raw.value, 18);
  const timestamp = timestampMs(raw.timestamp);
  if (!amount || timestamp == null) return null;
  const index = integerOf(raw.index);
  return {
    id: index == null ? undefined : `${raw.transaction_hash}:${index}`,
    parentHash: raw.transaction_hash,
    timestamp,
    traceAddress: index == null ? [] : [index],
    callType,
    from,
    to: raw.to == null && raw.created_contract == null ? null : destination,
    direction: inferDirection(wallet, from.address, destination?.address ?? null),
    asset: { symbol: nativeSymbol, amount },
    success: typeof raw.success === 'boolean' ? raw.success : undefined,
  };
}

function txStatus(value: unknown): WalletTransaction['status'] {
  if (value === 'ok' || value === 'success') return 'success';
  if (value === 'pending') return 'pending';
  return 'failed';
}

function methodOf(raw: Record<string, unknown>): string | undefined {
  const decoded = isRecord(raw.decoded_input) ? raw.decoded_input.method_call : undefined;
  if (typeof decoded === 'string' && decoded.trim()) return decoded.trim();
  if (typeof raw.method === 'string' && raw.method.trim()) return raw.method.trim();
  return undefined;
}

function feeOf(
  value: unknown,
  nativeSymbol: string,
  currentRate: unknown,
  historicRate: unknown,
): WalletTransaction['fee'] {
  if (!isRecord(value) || typeof value.value !== 'string' || isZeroUnits(value.value)) return undefined;
  const amount = fromUnits(value.value, 18);
  if (!amount) return undefined;
  return {
    symbol: nativeSymbol,
    amount,
    usdValue: usdOf(amount, historicRate ?? currentRate),
  };
}

function usdOf(amount: string, rate: unknown): number | undefined {
  if (rate == null || rate === '') return undefined;
  const price = typeof rate === 'number' ? rate : typeof rate === 'string' ? Number(rate) : Number.NaN;
  const quantity = Number(amount);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity === 0) return undefined;
  const usd = quantity * price;
  return Number.isFinite(usd) ? usd : undefined;
}

function timestampMs(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function integerOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function callTypeOf(value: unknown): InternalCallType | null {
  if (typeof value !== 'string') return null;
  const name = value.toLowerCase();
  if (name === 'create_2') return 'create2';
  if (name === 'suicide') return 'selfdestruct';
  return CALL_TYPES.has(name as InternalCallType) ? (name as InternalCallType) : null;
}
