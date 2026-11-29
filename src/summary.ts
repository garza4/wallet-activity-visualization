import type { FlowItem } from './types.js';

export type AssetNet = {
  symbol: string;
  net: number;
};

/**
 * Net change of the watched wallet from successful external and token legs.
 * Internal traces are omitted so a native transfer is not counted twice.
 * Routed and self legs do not change the net.
 */
export function netByAsset(items: readonly FlowItem[]): AssetNet[] {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.kind !== 'transaction' || item.failed) continue;
    const amount = Number(item.asset.amount);
    if (!Number.isFinite(amount)) continue;
    const sign = item.direction === 'in' ? 1 : item.direction === 'out' ? -1 : 0;
    if (sign === 0) continue;
    const symbol = item.asset.symbol;
    totals.set(symbol, (totals.get(symbol) ?? 0) + sign * amount);
  }
  return [...totals.entries()].map(([symbol, net]) => ({ symbol, net }));
}
