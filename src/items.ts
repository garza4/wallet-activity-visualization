import { directionLabel } from './direction.js';
import {
  formatAmount,
  formatTimestamp,
  formatTrace,
  formatUsd,
  isZeroAmount,
  partyFull,
  partyPrimary,
  shortAddress,
} from './format.js';
import { toMillis } from './time.js';
import type {
  DetailField,
  FlowItem,
  InternalTransaction,
  TransferDirection,
  WalletTransaction,
} from './types.js';

const DIRECTIONS = new Set<TransferDirection>(['in', 'out', 'self', 'routed']);

function warn(message: string): void {
  if (typeof console !== 'undefined') console.warn(`[wallet-activity-visualization] ${message}`);
}

function uniqueId(base: string, seen: Map<string, number>): string {
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}#${count + 1}`;
}

function ariaLabel(item: {
  kind: FlowItem['kind'];
  direction: TransferDirection;
  asset: FlowItem['asset'];
  from: FlowItem['from'];
  to: FlowItem['to'];
  timestamp: number;
  hash: string;
}, timeZone?: string): string {
  const noun = item.kind === 'internal' ? 'Internal transaction' : 'Transaction';
  const hashLabel = item.kind === 'internal' ? 'Parent hash' : 'Hash';
  return [
    `${noun}.`,
    `${directionLabel(item.direction)} ${formatAmount(item.asset)},`,
    `${partyPrimary(item.from)} to ${partyPrimary(item.to)},`,
    `${formatTimestamp(item.timestamp, timeZone)}.`,
    `${hashLabel} ${item.hash}.`,
  ].join(' ');
}

function transactionDetails(tx: WalletTransaction, timestamp: number, timeZone?: string): DetailField[] {
  const fields: DetailField[] = [
    { label: 'From', value: partyFull(tx.from), copyValue: tx.from.address, link: 'address', address: tx.from.address },
    {
      label: 'To',
      value: partyFull(tx.to),
      copyValue: tx.to?.address,
      link: tx.to ? 'address' : undefined,
      address: tx.to?.address,
    },
    { label: 'Hash', value: tx.hash, copyValue: tx.hash, link: 'tx' },
  ];
  if (tx.blockNumber != null) fields.push({ label: 'Block', value: tx.blockNumber.toLocaleString('en-US') });
  if (tx.status) fields.push({ label: 'Status', value: tx.status });
  if (tx.method) fields.push({ label: 'Method', value: tx.method });
  if (tx.logIndex != null) fields.push({ label: 'Log index', value: String(tx.logIndex) });
  if (tx.fee) fields.push({ label: 'Fee', value: formatAmount(tx.fee) });
  if (tx.asset.contractAddress) {
    fields.push({
      label: 'Token',
      value: tx.asset.contractAddress,
      copyValue: tx.asset.contractAddress,
      link: 'address',
      address: tx.asset.contractAddress,
    });
  }
  if (tx.asset.usdValue != null) fields.push({ label: 'USD', value: formatUsd(tx.asset.usdValue) });
  fields.push({ label: 'Time', value: formatTimestamp(timestamp, timeZone) });
  return fields;
}

function internalDetails(tx: InternalTransaction, timestamp: number, timeZone?: string): DetailField[] {
  const fields: DetailField[] = [
    { label: 'From', value: partyFull(tx.from), copyValue: tx.from.address, link: 'address', address: tx.from.address },
    {
      label: 'To',
      value: partyFull(tx.to),
      copyValue: tx.to?.address,
      link: tx.to ? 'address' : undefined,
      address: tx.to?.address,
    },
    { label: 'Parent hash', value: tx.parentHash, copyValue: tx.parentHash, link: 'parentTx' },
    { label: 'Call', value: tx.callType },
    { label: 'Trace', value: formatTrace(tx.traceAddress) },
  ];
  if (tx.success != null) fields.push({ label: 'Success', value: tx.success ? 'Yes' : 'No' });
  if (tx.gasUsed != null) fields.push({ label: 'Gas used', value: tx.gasUsed.toLocaleString('en-US') });
  if (tx.asset.contractAddress) {
    fields.push({
      label: 'Token',
      value: tx.asset.contractAddress,
      copyValue: tx.asset.contractAddress,
      link: 'address',
      address: tx.asset.contractAddress,
    });
  }
  if (tx.asset.usdValue != null) fields.push({ label: 'USD', value: formatUsd(tx.asset.usdValue) });
  fields.push({ label: 'Time', value: formatTimestamp(timestamp, timeZone) });
  return fields;
}

export function transactionsToFlowItems(
  transactions: readonly WalletTransaction[],
  timeZone?: string,
): FlowItem[] {
  const seen = new Map<string, number>();
  const items: FlowItem[] = [];
  for (const tx of transactions) {
    if (!tx || !tx.hash || !tx.from?.address || !tx.asset?.symbol || tx.asset.amount == null) {
      warn('Skipping a transfer that is missing a hash, from address, or asset.');
      continue;
    }
    if (!DIRECTIONS.has(tx.direction)) {
      warn(`Skipping ${tx.hash}: direction must be in, out, self, or routed.`);
      continue;
    }
    const timestamp = toMillis(tx.timestamp);
    if (!Number.isFinite(timestamp)) {
      warn(`Skipping ${tx.hash}: timestamp is not a finite number.`);
      continue;
    }
    const base = tx.logIndex != null ? `${tx.hash}:${tx.logIndex}` : tx.hash;
    const id = uniqueId(base, seen);
    const failed = tx.status === 'failed';
    const meta = [tx.status, tx.method, shortAddress(tx.hash)].filter(Boolean).join(' · ');
    const draft = {
      kind: 'transaction' as const,
      direction: tx.direction,
      asset: tx.asset,
      from: tx.from,
      to: tx.to ?? null,
      timestamp,
      hash: tx.hash,
    };
    items.push({
      ...draft,
      id,
      failed,
      meta,
      ariaLabel: ariaLabel(draft, timeZone),
      details: transactionDetails({ ...tx, to: tx.to ?? null }, timestamp, timeZone),
    });
  }
  return items;
}

export function internalTransactionsToFlowItems(
  transactions: readonly InternalTransaction[],
  timeZone?: string,
): FlowItem[] {
  const seen = new Map<string, number>();
  const items: FlowItem[] = [];
  for (const tx of transactions) {
    if (!tx || !tx.parentHash || !tx.from?.address || !tx.asset?.symbol || tx.asset.amount == null) {
      warn('Skipping an internal transaction that is missing a parent hash, from address, or asset.');
      continue;
    }
    if (!DIRECTIONS.has(tx.direction)) {
      warn(`Skipping internal call in ${tx.parentHash}: direction must be in, out, self, or routed.`);
      continue;
    }
    const timestamp = toMillis(tx.timestamp);
    if (!Number.isFinite(timestamp)) {
      warn(`Skipping internal call in ${tx.parentHash}: timestamp is not a finite number.`);
      continue;
    }
    const trace = Array.isArray(tx.traceAddress) ? tx.traceAddress : [];
    const base = tx.id ?? `${tx.parentHash}:${trace.join('.')}`;
    const id = uniqueId(base, seen);
    const failed = tx.success === false;
    const meta = [
      tx.callType,
      `trace ${formatTrace(trace)}`,
      `parent ${shortAddress(tx.parentHash)}`,
      tx.success === false ? 'reverted' : tx.success === true ? 'success' : undefined,
    ]
      .filter(Boolean)
      .join(' · ');
    const draft = {
      kind: 'internal' as const,
      direction: tx.direction,
      asset: tx.asset,
      from: tx.from,
      to: tx.to ?? null,
      timestamp,
      hash: tx.parentHash,
    };
    items.push({
      ...draft,
      id,
      failed,
      parentHash: tx.parentHash,
      callType: tx.callType,
      meta,
      ariaLabel: ariaLabel(draft, timeZone),
      details: internalDetails({ ...tx, to: tx.to ?? null, traceAddress: trace }, timestamp, timeZone),
    });
  }
  return items;
}

export function isZeroValue(item: FlowItem): boolean {
  return isZeroAmount(item.asset.amount);
}
