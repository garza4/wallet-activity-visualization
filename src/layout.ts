import { sameAddress } from './direction.js';
import { formatAmount, isZeroAmount, partyPrimary, shortAddress, truncate } from './format.js';
import { buildTicks, type TimeTick } from './time.js';
import type { AddressRef, FlowItem } from './types.js';

const ROW_H = 40;
const SPINE_BAND = 56;
const TOP = 16;
const AXIS_H = 36;
const BOTTOM = 10;
const GUTTER = 158;
const RIGHT = 108;
const JITTER = 7;

export const DRAG_THRESHOLD_PX = 6;
export const MIN_ZOOM_MS = 60_000;

const CREATE_LANE = '__create__';

export type FlowLane = {
  key: string;
  side: 'source' | 'destination';
  name: string;
  fullName: string;
  address?: string;
  y: number;
};

export type FlowMark = {
  id: string;
  x: number;
  yFrom: number;
  yTo: number;
  fromOnSpine: boolean;
  toOnSpine: boolean;
  self: boolean;
  strokeWidth: number;
  amountText: string;
  showAmount: boolean;
  labelX: number;
  labelY: number;
  labelLane: string;
};

export type PositionedTick = TimeTick & { x: number };

export type FlowLayout = {
  width: number;
  height: number;
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  axisY: number;
  spineY: number;
  t0: number;
  t1: number;
  lanes: FlowLane[];
  marks: FlowMark[];
  ticks: PositionedTick[];
};

type LaneDraft = {
  key: string;
  side: 'source' | 'destination';
  name: string;
  fullName: string;
  address?: string;
  y: number;
};

function lanePresentation(party: AddressRef | null): Pick<LaneDraft, 'name' | 'fullName' | 'address'> {
  if (!party) return { name: 'Contract creation', fullName: 'Contract creation' };
  const primary = partyPrimary(party);
  const named = Boolean(party.label) || /^0x0+$/i.test(party.address.trim());
  return {
    name: truncate(primary, 22),
    fullName: party.label ? `${party.label} ${party.address}` : party.address,
    address: named ? shortAddress(party.address) : undefined,
  };
}

function laneKey(party: AddressRef | null, walletAddress: string): string | null {
  if (!party) return CREATE_LANE;
  if (sameAddress(party.address, walletAddress)) return null;
  return party.address.trim().toLowerCase();
}

function magnitude(item: FlowItem, useUsd: boolean): number {
  if (useUsd) return Math.max(item.asset.usdValue ?? 0, 0);
  const amount = Number(item.asset.amount);
  return Number.isFinite(amount) ? Math.abs(amount) : 0;
}

function strokeWidth(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 1.25;
  return 1.35 + 3.4 * Math.sqrt(value / max);
}

export function layoutFlow(
  items: readonly FlowItem[],
  options: {
    width: number;
    wallet: AddressRef;
    timeRange: readonly [number, number];
    timeZone?: string;
  },
): FlowLayout {
  const width = Math.max(options.width, GUTTER + RIGHT + 40);
  const plotLeft = GUTTER;
  const plotRight = width - RIGHT;
  const walletAddress = options.wallet.address;
  let t0 = options.timeRange[0];
  let t1 = options.timeRange[1];
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t0 === t1) {
    const anchor = Number.isFinite(t0) ? t0 : 0;
    t0 = anchor - 3_600_000;
    t1 = anchor + 3_600_000;
  }
  if (t1 < t0) [t0, t1] = [t1, t0];

  const sorted = items
    .filter((item) => Number.isFinite(item.timestamp) && item.timestamp >= t0 && item.timestamp <= t1)
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));

  const drafts: LaneDraft[] = [];
  const byKey = new Map<string, LaneDraft>();

  const ensure = (key: string, side: LaneDraft['side'], party: AddressRef | null): LaneDraft => {
    const existing = byKey.get(key);
    if (existing) return existing;
    const lane: LaneDraft = { key, side, y: 0, ...lanePresentation(party) };
    byKey.set(key, lane);
    drafts.push(lane);
    return lane;
  };

  for (const item of sorted) {
    if (item.direction === 'self') continue;
    const fromKey = laneKey(item.from, walletAddress);
    const toKey = laneKey(item.to, walletAddress);
    if (fromKey) ensure(fromKey, 'source', item.from);
    if (toKey) ensure(toKey, 'destination', toKey === CREATE_LANE ? null : item.to);
  }

  const sources = drafts.filter((lane) => lane.side === 'source');
  const destinations = drafts.filter((lane) => lane.side === 'destination');
  sources.forEach((lane, index) => {
    lane.y = TOP + index * ROW_H + ROW_H / 2;
  });
  const spineY = TOP + sources.length * ROW_H + SPINE_BAND / 2;
  const destOrigin = TOP + sources.length * ROW_H + SPINE_BAND;
  destinations.forEach((lane, index) => {
    lane.y = destOrigin + index * ROW_H + ROW_H / 2;
  });
  const axisY = destOrigin + destinations.length * ROW_H + 8;
  const height = axisY + AXIS_H + BOTTOM;
  const plotTop = 8;

  const yOf = (key: string | null): number => {
    if (key == null) return spineY;
    return byKey.get(key)?.y ?? spineY;
  };

  const xAt = (timestamp: number): number => {
    const portion = (timestamp - t0) / (t1 - t0);
    return plotLeft + portion * (plotRight - plotLeft);
  };

  const groups = new Map<number, FlowItem[]>();
  for (const item of sorted) {
    const group = groups.get(item.timestamp);
    if (group) group.push(item);
    else groups.set(item.timestamp, [item]);
  }

  const valued = sorted.filter((item) => !isZeroAmount(item.asset.amount));
  const useUsd =
    valued.length > 0 && valued.every((item) => item.asset.usdValue != null && (item.asset.usdValue ?? 0) > 0);
  const magnitudes = sorted.map((item) => magnitude(item, useUsd));
  const maxMagnitude = Math.max(0, ...magnitudes);

  const marks: FlowMark[] = sorted.map((item) => {
    const group = groups.get(item.timestamp) ?? [item];
    const index = Math.max(0, group.indexOf(item));
    const jitter = (index - (group.length - 1) / 2) * JITTER;
    const x = Math.min(plotRight, Math.max(plotLeft, xAt(item.timestamp) + jitter));
    const self = item.direction === 'self';
    const fromKey = self ? null : laneKey(item.from, walletAddress);
    const toKey = self ? null : laneKey(item.to, walletAddress);
    const yFrom = self ? spineY : yOf(fromKey);
    const yTo = self ? spineY : yOf(toKey);
    const fromOnSpine = self || fromKey == null || yFrom === spineY;
    const toOnSpine = self || toKey == null || yTo === spineY;
    const labelLane = self ? '__spine__' : toOnSpine ? (fromKey ?? '__spine__') : (toKey ?? '__spine__');
    const labelY = self ? spineY - 16 : (toOnSpine ? yFrom : yTo) - 10;
    return {
      id: item.id,
      x,
      yFrom,
      yTo,
      fromOnSpine,
      toOnSpine,
      self,
      strokeWidth: strokeWidth(magnitude(item, useUsd), maxMagnitude),
      amountText: formatAmount(item.asset),
      showAmount: false,
      labelX: x + 10,
      labelY,
      labelLane,
    };
  });

  const labelEnds = new Map<string, number>();
  marks.forEach((mark, index) => {
    const item = sorted[index];
    if (!item || isZeroAmount(item.asset.amount)) return;
    const textWidth = mark.amountText.length * 6.6;
    const lastEnd = labelEnds.get(mark.labelLane) ?? Number.NEGATIVE_INFINITY;
    if (mark.labelX < lastEnd + 8) return;
    mark.showAmount = true;
    labelEnds.set(mark.labelLane, mark.labelX + textWidth);
  });

  const maxTicks = Math.max(2, Math.floor((plotRight - plotLeft) / 96));
  const ticks = buildTicks(t0, t1, maxTicks, options.timeZone)
    .filter((tick) => tick.time >= t0 && tick.time <= t1)
    .map((tick) => ({ ...tick, x: xAt(tick.time) }));

  return {
    width,
    height,
    plotLeft,
    plotRight,
    plotTop,
    axisY,
    spineY,
    t0,
    t1,
    lanes: drafts.map((lane) => ({ ...lane })),
    marks,
    ticks,
  };
}

export function tickX(layout: FlowLayout, time: number): number {
  const span = layout.t1 - layout.t0;
  if (span === 0) return layout.plotLeft;
  const portion = (time - layout.t0) / span;
  return layout.plotLeft + portion * (layout.plotRight - layout.plotLeft);
}

export function zoomRangeFromPixels(
  x0: number,
  x1: number,
  layout: Pick<FlowLayout, 'plotLeft' | 'plotRight' | 't0' | 't1'>,
): [number, number] | null {
  if (Math.abs(x1 - x0) < DRAG_THRESHOLD_PX) return null;
  const span = layout.plotRight - layout.plotLeft;
  if (span <= 0) return null;
  const timeAt = (x: number) => {
    const portion = Math.min(1, Math.max(0, (x - layout.plotLeft) / span));
    return layout.t0 + portion * (layout.t1 - layout.t0);
  };
  let start = timeAt(Math.min(x0, x1));
  let end = timeAt(Math.max(x0, x1));
  if (end - start < MIN_ZOOM_MS) {
    const mid = (start + end) / 2;
    start = mid - MIN_ZOOM_MS / 2;
    end = mid + MIN_ZOOM_MS / 2;
  }
  return [start, end];
}
