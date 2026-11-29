import type { AddressRef, AssetAmount } from './types.js';

const NARROW_SPACE = /[\u202f\u00a0]/g;

export function tidySpaces(value: string): string {
  return value.replace(NARROW_SPACE, ' ');
}

export function isZeroAddress(address: string): boolean {
  return /^0x0+$/i.test(address.trim());
}

export function shortAddress(address: string): string {
  const value = address.trim();
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

export function isZeroAmount(amount: string): boolean {
  const value = Number(amount);
  return Number.isFinite(value) && value === 0;
}

export function formatQuantity(amount: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
  return tidySpaces(
    new Intl.NumberFormat('en-US', {
      maximumFractionDigits: digits,
      minimumFractionDigits: 0,
    }).format(value),
  );
}

export function formatSignedQuantity(amount: number): string {
  if (!Number.isFinite(amount) || Object.is(amount, -0)) return formatQuantity('0');
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return `${sign}${formatQuantity(String(Math.abs(amount)))}`;
}

export function formatAmount(asset: AssetAmount): string {
  return `${formatQuantity(asset.amount)} ${asset.symbol}`;
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '';
  return tidySpaces(
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(value),
  );
}

export function formatTimestamp(timestamp: number, timeZone?: string): string {
  return tidySpaces(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(timestamp),
  );
}

export function formatClock(timestamp: number, timeZone?: string): string {
  return tidySpaces(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(timestamp),
  );
}

export function formatDay(timestamp: number, timeZone?: string): string {
  return tidySpaces(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(timestamp),
  );
}

export function formatDayKey(timestamp: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(timestamp);
}

export function formatRange(range: readonly [number, number], timeZone?: string): string {
  const [start, end] = range;
  const sameDay = formatDayKey(start, timeZone) === formatDayKey(end, timeZone);
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (sameDay) return tidySpaces(date.format(start));
  return `${tidySpaces(date.format(start))} – ${tidySpaces(date.format(end))}`;
}

export function partyPrimary(party: AddressRef | null): string {
  if (!party) return 'Contract creation';
  if (isZeroAddress(party.address)) return party.label ?? 'Burn address';
  return party.label ?? shortAddress(party.address);
}

export function partyFull(party: AddressRef | null): string {
  if (!party) return 'Contract creation';
  if (isZeroAddress(party.address)) return party.label ?? 'Burn address';
  if (party.label) return `${party.label} · ${party.address}`;
  return party.address;
}

export function formatTrace(trace: readonly number[]): string {
  return trace.length === 0 ? '[]' : trace.join('.');
}

export function safeHttpUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return undefined;
  }
  return undefined;
}
