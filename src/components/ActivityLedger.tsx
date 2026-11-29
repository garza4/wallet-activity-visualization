import { useMemo } from 'react';
import { cx } from '../cx.js';
import { directionLabel } from '../direction.js';
import { formatAmount, formatClock, formatDay, formatDayKey, partyPrimary } from '../format.js';
import type { FlowItem } from '../types.js';

const EMPTY = new Set<string>();

export type ActivityLedgerProps = {
  items: readonly FlowItem[];
  label: string;
  timeZone?: string;
  activeId?: string | null;
  pinnedId?: string | null;
  relatedIds?: ReadonlySet<string>;
  onHover?: (id: string | null) => void;
  onSelect?: (id: string) => void;
  emptyLabel?: string;
};

export function ActivityLedger({
  items,
  label,
  timeZone,
  activeId = null,
  pinnedId = null,
  relatedIds,
  onHover,
  onSelect,
  emptyLabel = 'No entries in this view.',
}: ActivityLedgerProps) {
  const related = relatedIds ?? EMPTY;
  const groups = useMemo(() => {
    const sorted = items
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id));
    const buckets: { key: string; label: string; items: FlowItem[] }[] = [];
    for (const item of sorted) {
      const key = formatDayKey(item.timestamp, timeZone);
      const last = buckets[buckets.length - 1];
      if (last && last.key === key) last.items.push(item);
      else buckets.push({ key, label: formatDay(item.timestamp, timeZone), items: [item] });
    }
    return buckets;
  }, [items, timeZone]);

  if (items.length === 0) return <p className="wav-empty">{emptyLabel}</p>;

  return (
    <div className={cx('wav-ledger', activeId && 'is-dimmed')} aria-label={label}>
      {groups.map((group) => (
        <section key={group.key}>
          <h4 className="wav-day">{group.label}</h4>
          <ol>
            {group.items.map((item) => {
              const hot = item.id === activeId;
              const isRelated = !hot && related.has(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cx('wav-row', hot && 'is-hot', isRelated && 'is-related')}
                    aria-label={item.ariaLabel}
                    aria-pressed={item.id === pinnedId}
                    data-direction={item.direction}
                    data-failed={item.failed ? 'true' : 'false'}
                    data-kind={item.kind}
                    onMouseEnter={() => onHover?.(item.id)}
                    onMouseLeave={() => onHover?.(null)}
                    onFocus={() => onHover?.(item.id)}
                    onBlur={() => onHover?.(null)}
                    onClick={() => onSelect?.(item.id)}
                  >
                    <span className="wav-pill" data-direction={item.direction}>
                      {directionLabel(item.direction)}
                    </span>
                    <span className="wav-amt">{formatAmount(item.asset)}</span>
                    <span className="wav-route">
                      {partyPrimary(item.from)} → {partyPrimary(item.to)}
                    </span>
                    <time className="wav-clock" dateTime={new Date(item.timestamp).toISOString()}>
                      {formatClock(item.timestamp, timeZone)}
                    </time>
                    <span className="wav-sub">{item.meta}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
