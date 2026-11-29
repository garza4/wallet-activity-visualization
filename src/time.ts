import { tidySpaces } from './format.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const STEPS = [
  MINUTE,
  5 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
  2 * DAY,
  7 * DAY,
  30 * DAY,
  90 * DAY,
  365 * DAY,
];

export type TimeTick = {
  time: number;
  label: string;
};

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/**
 * Values below 1e12 are treated as unix seconds.
 * Milliseconds from September 2001 onward are already at least 1e12.
 */
export function toMillis(timestamp: number): number {
  if (!Number.isFinite(timestamp)) return Number.NaN;
  if (Math.abs(timestamp) < 1e12) return timestamp * 1000;
  return timestamp;
}

export function chooseStep(spanMs: number, maxTicks: number): number {
  const span = Math.max(spanMs, 1);
  const max = Math.max(2, maxTicks);
  for (const step of STEPS) {
    if (span / step <= max) return step;
  }
  const year = 365 * DAY;
  return Math.ceil(span / max / year) * year;
}

export function formatTick(
  time: number,
  step: number,
  span: number,
  timeZone?: string,
): string {
  if (step < DAY) {
    const options: Intl.DateTimeFormatOptions = {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    };
    if (span > 1.5 * DAY) {
      options.month = 'short';
      options.day = 'numeric';
    }
    return tidySpaces(new Intl.DateTimeFormat('en-US', options).format(time));
  }
  if (step < 30 * DAY) {
    return tidySpaces(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        month: 'short',
        day: 'numeric',
      }).format(time),
    );
  }
  return tidySpaces(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      year: 'numeric',
    }).format(time),
  );
}

function zonedParts(instant: number, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - instant;
}

function zonedTimeToUtc(parts: ZonedParts, timeZone: string): number {
  const guess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const corrected = guess - zoneOffsetMs(guess, timeZone);
  return guess - zoneOffsetMs(corrected, timeZone);
}

function floorToStep(instant: number, step: number, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  if (step >= DAY) {
    return zonedTimeToUtc({ ...parts, hour: 0, minute: 0, second: 0 }, timeZone);
  }
  const stepMinutes = step / MINUTE;
  const totalMinutes = parts.hour * 60 + parts.minute;
  const floored = Math.floor(totalMinutes / stepMinutes) * stepMinutes;
  return zonedTimeToUtc(
    {
      ...parts,
      hour: Math.floor(floored / 60),
      minute: floored % 60,
      second: 0,
    },
    timeZone,
  );
}

function addStep(instant: number, step: number, timeZone: string): number {
  if (step >= DAY && step % DAY === 0) {
    const parts = zonedParts(instant, timeZone);
    const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + step / DAY));
    return zonedTimeToUtc(
      {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        hour: parts.hour,
        minute: parts.minute,
        second: 0,
      },
      timeZone,
    );
  }
  return instant + step;
}

export function resolveTimeZone(timeZone?: string): string {
  if (timeZone) return timeZone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildTicks(
  start: number,
  end: number,
  maxTicks: number,
  timeZone?: string,
): TimeTick[] {
  let t0 = start;
  let t1 = end;
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return [];
  if (t1 < t0) [t0, t1] = [t1, t0];
  const span = Math.max(t1 - t0, 1);
  const step = chooseStep(span, maxTicks);
  const zone = resolveTimeZone(timeZone);
  const ticks: TimeTick[] = [];
  let cursor = floorToStep(t0, step, zone);
  if (cursor < t0) cursor = addStep(cursor, step, zone);
  let guard = 0;
  while (cursor <= t1 && guard < 120) {
    if (cursor >= t0) {
      ticks.push({ time: cursor, label: formatTick(cursor, step, span, zone) });
    }
    const next = addStep(cursor, step, zone);
    if (next <= cursor) break;
    cursor = next;
    guard += 1;
  }
  if (ticks.length === 0) {
    ticks.push({ time: t0, label: formatTick(t0, step, span, zone) });
  }
  return ticks;
}

/** Domain covering every finite timestamp, with a little padding so endpoint marks are not clipped. */
export function timeExtent(timestamps: readonly number[]): [number, number] | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const timestamp of timestamps) {
    if (!Number.isFinite(timestamp)) continue;
    min = Math.min(min, timestamp);
    max = Math.max(max, timestamp);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min === max) return [min - HOUR, max + HOUR];
  const pad = (max - min) * 0.04;
  return [min - pad, max + pad];
}
