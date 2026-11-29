import { describe, expect, it, vi } from 'vitest';
import { inferDirection } from './direction.js';
import { formatTimestamp } from './format.js';
import { internalTransactionsToFlowItems, transactionsToFlowItems } from './items.js';
import { layoutFlow, zoomRangeFromPixels } from './layout.js';
import { netByAsset } from './summary.js';
import { buildTicks } from './time.js';
import type { AddressRef, FlowItem, WalletTransaction } from './types.js';

const wallet: AddressRef = { address: '0xAbC', label: 'primary.eth' };

function tx(overrides: Partial<WalletTransaction> = {}): WalletTransaction {
  return {
    hash: '0xaaa',
    timestamp: Date.UTC(2026, 10, 2, 15, 4),
    from: { address: '0x111', label: 'Coinbase' },
    to: { address: '0xAbC', label: 'primary.eth' },
    direction: 'in',
    asset: { symbol: 'ETH', amount: '2.4', usdValue: 100 },
    ...overrides,
  };
}

function flow(overrides: Partial<FlowItem> & Pick<FlowItem, 'id' | 'timestamp' | 'direction'>): FlowItem {
  return {
    kind: 'transaction',
    from: { address: '0x111', label: 'Source' },
    to: wallet,
    asset: { symbol: 'ETH', amount: '1', usdValue: 100 },
    failed: false,
    hash: overrides.id,
    ariaLabel: overrides.id,
    meta: '',
    details: [],
    ...overrides,
  };
}

describe('inferDirection', () => {
  it('classifies endpoints relative to the wallet, ignoring case', () => {
    expect(inferDirection('0xAbC', '0xabc', '0xdef')).toBe('out');
    expect(inferDirection('0xAbC', '0xdef', '0xABC')).toBe('in');
    expect(inferDirection('0xAbC', '0xabc', '0xAbC')).toBe('self');
    expect(inferDirection('0xAbC', '0x111', '0x222')).toBe('routed');
    expect(inferDirection('0xAbC', '0xabc', null)).toBe('out');
  });
});

describe('transactionsToFlowItems', () => {
  it('accepts unix seconds and keeps unix milliseconds', () => {
    const seconds = 1_762_000_000;
    const fromSeconds = transactionsToFlowItems([tx({ timestamp: seconds })]);
    const fromMillis = transactionsToFlowItems([tx({ timestamp: seconds * 1000 })]);
    expect(fromSeconds[0]?.timestamp).toBe(seconds * 1000);
    expect(fromMillis[0]?.timestamp).toBe(seconds * 1000);
  });

  it('gives each leg of a hash its own id and skips malformed rows', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items = transactionsToFlowItems([
      tx({ hash: '0xparent' }),
      tx({ hash: '0xparent', logIndex: 4, direction: 'out', from: wallet, to: { address: '0x222' } }),
      tx({ hash: '', asset: { symbol: '', amount: '' } }),
    ]);
    expect(items.map((item) => item.id)).toEqual(['0xparent', '0xparent:4']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('time labels', () => {
  it('formats instants in the requested zone', () => {
    const instant = Date.UTC(2026, 10, 2, 15, 4);
    expect(formatTimestamp(instant, 'UTC')).toBe('Nov 2, 2026, 3:04 PM');
    expect(formatTimestamp(instant, 'Etc/GMT+5')).toBe('Nov 2, 2026, 10:04 AM');
  });

  it('places day ticks on midnight inside a multi-day range', () => {
    const start = Date.UTC(2026, 10, 2);
    const end = Date.UTC(2026, 10, 20);
    expect(buildTicks(start, end, 8, 'UTC').map((tick) => tick.label)).toEqual(['Nov 2', 'Nov 9', 'Nov 16']);
  });
});

describe('layoutFlow', () => {
  const range = [Date.UTC(2026, 10, 1), Date.UTC(2026, 10, 30)] as const;

  it('puts sources above the wallet and destinations below it', () => {
    const layout = layoutFlow(
      [
        flow({ id: 'in', timestamp: Date.UTC(2026, 10, 2), direction: 'in' }),
        flow({
          id: 'out',
          timestamp: Date.UTC(2026, 10, 3),
          direction: 'out',
          from: wallet,
          to: { address: '0x222', label: 'Uniswap Router' },
        }),
        flow({
          id: 'routed',
          timestamp: Date.UTC(2026, 10, 4),
          direction: 'routed',
          from: { address: '0x333', label: 'Router' },
          to: { address: '0x444', label: 'Pool' },
        }),
        flow({
          id: 'self',
          timestamp: Date.UTC(2026, 10, 5),
          direction: 'self',
          from: wallet,
          to: wallet,
        }),
        flow({
          id: 'create',
          timestamp: Date.UTC(2026, 10, 6),
          direction: 'out',
          from: wallet,
          to: null,
        }),
      ],
      { width: 800, wallet, timeRange: range, timeZone: 'UTC' },
    );

    const mark = (id: string) => layout.marks.find((entry) => entry.id === id);
    const incoming = mark('in');
    const outgoing = mark('out');
    const routed = mark('routed');
    const self = mark('self');
    expect(incoming && incoming.yFrom).toBeLessThan(layout.spineY);
    expect(incoming?.yTo).toBe(layout.spineY);
    expect(outgoing?.yFrom).toBe(layout.spineY);
    expect(outgoing && outgoing.yTo).toBeGreaterThan(layout.spineY);
    expect(routed && routed.yFrom).toBeLessThan(layout.spineY);
    expect(routed && routed.yTo).toBeGreaterThan(layout.spineY);
    expect(self?.self).toBe(true);
    expect(self?.yFrom).toBe(layout.spineY);
    expect(layout.lanes.some((lane) => lane.name === 'Contract creation' && lane.side === 'destination')).toBe(true);
    expect(mark('out')!.x).toBeGreaterThan(mark('in')!.x);
  });

  it('separates transfers that share a timestamp and scales thickness by value', () => {
    const layout = layoutFlow(
      [
        flow({ id: 'small', timestamp: Date.UTC(2026, 10, 8, 12), direction: 'in', asset: { symbol: 'ETH', amount: '1', usdValue: 100 } }),
        flow({
          id: 'large',
          timestamp: Date.UTC(2026, 10, 8, 12),
          direction: 'in',
          from: { address: '0x999', label: 'Other' },
          asset: { symbol: 'ETH', amount: '4', usdValue: 400 },
        }),
      ],
      { width: 800, wallet, timeRange: range, timeZone: 'UTC' },
    );
    const small = layout.marks.find((mark) => mark.id === 'small');
    const large = layout.marks.find((mark) => mark.id === 'large');
    expect(small && large && Math.abs(small.x - large.x)).toBeCloseTo(7);
    expect(large!.strokeWidth).toBeGreaterThan(small!.strokeWidth);
  });
});

describe('zoomRangeFromPixels', () => {
  const layout = { plotLeft: 100, plotRight: 500, t0: 0, t1: 1_000_000 };

  it('ignores a click and returns a window for a drag', () => {
    expect(zoomRangeFromPixels(120, 124, layout)).toBeNull();
    const zoom = zoomRangeFromPixels(100, 300, layout);
    expect(zoom?.[0]).toBe(0);
    expect(zoom?.[1]).toBe(500_000);
  });
});

describe('netByAsset', () => {
  it('sums successful transfer legs and skips internal traces', () => {
    const items = [
      ...transactionsToFlowItems([
        tx({ asset: { symbol: 'ETH', amount: '2.4', usdValue: 1 } }),
        tx({
          hash: '0xfail',
          direction: 'out',
          from: wallet,
          to: { address: '0x222' },
          asset: { symbol: 'ETH', amount: '1', usdValue: 1 },
          status: 'failed',
        }),
        tx({
          hash: '0xusdc',
          logIndex: 1,
          asset: { symbol: 'USDC', amount: '50', usdValue: 50 },
        }),
      ]),
      ...internalTransactionsToFlowItems([
        {
          parentHash: '0xaaa',
          timestamp: Date.UTC(2026, 10, 2),
          traceAddress: [0],
          callType: 'call',
          from: { address: '0x111' },
          to: wallet,
          direction: 'in',
          asset: { symbol: 'ETH', amount: '9' },
        },
      ]),
    ];
    expect(netByAsset(items)).toEqual([
      { symbol: 'ETH', net: 2.4 },
      { symbol: 'USDC', net: 50 },
    ]);
  });
});
