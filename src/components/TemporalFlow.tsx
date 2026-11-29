import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react';
import { cx } from '../cx.js';
import { formatRange, isZeroAmount, shortAddress, truncate } from '../format.js';
import { layoutFlow, zoomRangeFromPixels, type FlowMark } from '../layout.js';
import { timeExtent } from '../time.js';
import type { AddressRef, FlowItem } from '../types.js';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const EMPTY = new Set<string>();

export type TemporalFlowProps = {
  wallet: AddressRef;
  items: readonly FlowItem[];
  title: string;
  description?: string;
  /** Controlled time domain in unix milliseconds. Omit to let the chart manage zoom. */
  timeRange?: readonly [number, number];
  timeZone?: string;
  /** When `timeRange` is controlled, pass whether it differs from the full extent. */
  zoomed?: boolean;
  /** Mark to emphasize. Omit to let the chart track hover and pin itself. */
  activeId?: string | null;
  /** Pinned mark. Omit to let the chart track pin itself. */
  pinnedId?: string | null;
  relatedIds?: ReadonlySet<string>;
  onHover?: (id: string | null) => void;
  /** Called with the clicked id. The parent decides whether that toggles a pin. */
  onSelect?: (id: string) => void;
  onZoom?: (range: [number, number] | null) => void;
  emptyLabel?: string;
};

function eventToSvgX(event: ReactPointerEvent<SVGSVGElement>): number {
  const svg = event.currentTarget;
  const rect = svg.getBoundingClientRect();
  const width = svg.width.baseVal.value || rect.width || 1;
  const scale = rect.width / width || 1;
  return (event.clientX - rect.left) / scale;
}

function diamond(x: number, y: number, radius: number): string {
  return `M ${x} ${y - radius} L ${x + radius} ${y} L ${x} ${y + radius} L ${x - radius} ${y} Z`;
}

function connector(mark: FlowMark): string {
  if (mark.self) {
    const radius = 11;
    return `M ${mark.x - radius} ${mark.yFrom} a ${radius} ${radius} 0 1 0 ${radius * 2} 0 a ${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
  }
  return `M ${mark.x} ${mark.yFrom} L ${mark.x} ${mark.yTo}`;
}

function tickAnchor(x: number, left: number, right: number): 'start' | 'middle' | 'end' {
  if (x - left < 36) return 'start';
  if (right - x < 36) return 'end';
  return 'middle';
}

export function TemporalFlow({
  wallet,
  items,
  title,
  description,
  timeRange,
  timeZone,
  zoomed,
  activeId,
  pinnedId,
  relatedIds,
  onHover,
  onSelect,
  onZoom,
  emptyLabel = 'No activity in this range.',
}: TemporalFlowProps) {
  const measureRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinId, setPinId] = useState<string | null>(null);
  const [internalZoom, setInternalZoom] = useState<[number, number] | null>(null);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const drag = useRef<{ x0: number } | null>(null);

  useIsoLayoutEffect(() => {
    const element = measureRef.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fallback = useMemo<[number, number]>(() => {
    const end = Date.now();
    return [end - 7 * 86_400_000, end];
  }, []);
  const extent = useMemo(
    () => timeExtent(items.map((item) => item.timestamp)) ?? fallback,
    [items, fallback],
  );
  const range = timeRange ?? internalZoom ?? extent;
  const rangeStart = range[0];
  const rangeEnd = range[1];
  const isZoomed = zoomed ?? internalZoom != null;
  const active = activeId !== undefined ? activeId : (hoverId ?? pinId);
  const pinned = pinnedId !== undefined ? pinnedId : pinId;
  const related = relatedIds ?? EMPTY;

  const layout = useMemo(
    () =>
      layoutFlow(items, {
        width: Math.max(width, 640),
        wallet: { address: wallet.address, label: wallet.label },
        timeRange: [rangeStart, rangeEnd],
        timeZone,
      }),
    [items, width, wallet.address, wallet.label, rangeStart, rangeEnd, timeZone],
  );

  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const orderedMarks = useMemo(() => {
    const score = (id: string) => (id === active ? 2 : related.has(id) ? 1 : 0);
    return layout.marks.slice().sort((a, b) => score(a.id) - score(b.id));
  }, [layout.marks, active, related]);

  const applyZoom = (next: [number, number] | null) => {
    onZoom?.(next);
    if (timeRange === undefined) setInternalZoom(next);
  };

  const hover = (id: string | null) => {
    onHover?.(id);
    if (activeId === undefined) setHoverId(id);
  };

  const select = (id: string) => {
    if (pinnedId !== undefined) {
      onSelect?.(id);
      return;
    }
    const next = id === pinId ? null : id;
    setPinId(next);
    if (next) onSelect?.(next);
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const target = event.target;
    if (target instanceof Element && target.closest('.wav-mark')) return;
    const x = eventToSvgX(event);
    drag.current = { x0: x };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft([x, x]);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    setDraft([drag.current.x0, eventToSvgX(event)]);
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const next = zoomRangeFromPixels(drag.current.x0, eventToSvgX(event), layout);
    drag.current = null;
    setDraft(null);
    if (next) applyZoom(next);
  };

  const onDoubleClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    const target = event.target;
    if (target instanceof Element && target.closest('.wav-mark')) return;
    applyZoom(null);
  };

  const walletLabel = truncate(wallet.label ?? shortAddress(wallet.address), 20);

  return (
    <div className="wav-chart" ref={measureRef}>
      <div className="wav-chart-head">
        <div>
          <h3 className="wav-chart-title">
            {title} <span className="wav-filter-count">{layout.marks.length}</span>
          </h3>
          <p className="wav-chart-range">{formatRange([layout.t0, layout.t1], timeZone)}</p>
        </div>
        {isZoomed && (
          <button type="button" className="wav-text-button" onClick={() => applyZoom(null)}>
            Full range
          </button>
        )}
      </div>
      {description && <p className="wav-chart-desc">{description}</p>}
      <div className="wav-chart-scroll">
        <svg
          role="group"
          aria-label={title}
          width={layout.width}
          height={layout.height}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={() => {
            drag.current = null;
            setDraft(null);
          }}
          onDoubleClick={onDoubleClick}
        >
          <desc>
            Time runs from left to right. Each line connects a transfer&apos;s source to its destination.
            The center line is the watched wallet.
          </desc>
          {layout.ticks.map((tick) => (
            <line
              key={tick.time}
              className="wav-gridline"
              x1={tick.x}
              x2={tick.x}
              y1={layout.plotTop}
              y2={layout.axisY}
            />
          ))}
          {layout.lanes.map((lane) => (
            <g key={lane.key}>
              <title>{lane.fullName}</title>
              <text
                className="wav-lane-name"
                x={12}
                y={lane.address ? lane.y - 7 : lane.y}
                dominantBaseline="middle"
              >
                {lane.name}
              </text>
              {lane.address && (
                <text className="wav-lane-sub" x={12} y={lane.y + 9} dominantBaseline="middle">
                  {lane.address}
                </text>
              )}
            </g>
          ))}
          <line
            className="wav-spine"
            x1={layout.plotLeft}
            x2={layout.plotRight}
            y1={layout.spineY}
            y2={layout.spineY}
          />
          <text
            className="wav-spine-label"
            x={layout.plotLeft - 12}
            y={layout.spineY}
            textAnchor="end"
            dominantBaseline="middle"
          >
            {walletLabel}
          </text>
          <line
            className="wav-axis"
            x1={layout.plotLeft}
            x2={layout.plotRight}
            y1={layout.axisY}
            y2={layout.axisY}
          />
          {layout.ticks.map((tick) => (
            <text
              key={`label-${tick.time}`}
              className="wav-tick"
              x={tick.x}
              y={layout.axisY + 18}
              textAnchor={tickAnchor(tick.x, layout.plotLeft, layout.plotRight)}
            >
              {tick.label}
            </text>
          ))}
          <g className={active ? 'wav-plot is-dimmed' : 'wav-plot'}>
            {orderedMarks.map((mark) => {
              const item = itemById.get(mark.id);
              if (!item) return null;
              const hot = mark.id === active;
              const isRelated = !hot && related.has(mark.id);
              const zero = isZeroAmount(item.asset.amount);
              const midY = (mark.yFrom + mark.yTo) / 2;
              return (
                <g
                  key={mark.id}
                  className={cx('wav-mark', hot && 'is-hot', isRelated && 'is-related', zero && 'is-zero', item.failed && 'is-failed')}
                  data-direction={item.direction}
                  tabIndex={0}
                  role="button"
                  aria-label={item.ariaLabel}
                  aria-pressed={mark.id === pinned}
                  onMouseEnter={() => hover(mark.id)}
                  onMouseLeave={() => hover(null)}
                  onFocus={() => hover(mark.id)}
                  onBlur={() => hover(null)}
                  onClick={(event) => {
                    event.stopPropagation();
                    select(mark.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      select(mark.id);
                    }
                  }}
                >
                  <path className="wav-link" d={connector(mark)} strokeWidth={mark.strokeWidth} />
                  {!mark.fromOnSpine && <circle className="wav-node" cx={mark.x} cy={mark.yFrom} r={4.5} />}
                  {!mark.toOnSpine && <circle className="wav-node" cx={mark.x} cy={mark.yTo} r={4.5} />}
                  {!mark.self && mark.fromOnSpine !== mark.toOnSpine && (
                    <path className="wav-node" d={diamond(mark.x, layout.spineY, 4.5)} />
                  )}
                  {!mark.self && !mark.fromOnSpine && !mark.toOnSpine && (
                    <circle className="wav-pass" cx={mark.x} cy={layout.spineY} r={3.5} />
                  )}
                  {mark.self && <circle className="wav-node" cx={mark.x} cy={mark.yFrom} r={3} />}
                  <circle className="wav-focus-ring" cx={mark.x} cy={mark.self ? mark.yFrom : midY} r={13} />
                  {mark.showAmount && (
                    <text className="wav-amt-label" x={mark.labelX} y={mark.labelY} dominantBaseline="middle">
                      {mark.amountText}
                    </text>
                  )}
                  <rect
                    className="wav-hit"
                    x={mark.x - 8}
                    y={Math.min(mark.yFrom, mark.yTo) - (mark.self ? 12 : 0)}
                    width={16}
                    height={Math.max(mark.self ? 24 : 16, Math.abs(mark.yTo - mark.yFrom))}
                  />
                </g>
              );
            })}
          </g>
          {draft && (
            <rect
              className="wav-brush"
              x={Math.min(draft[0], draft[1])}
              y={layout.plotTop}
              width={Math.abs(draft[1] - draft[0])}
              height={Math.max(0, layout.axisY - layout.plotTop)}
            />
          )}
        </svg>
      </div>
      {layout.marks.length === 0 && <p className="wav-empty">{emptyLabel}</p>}
    </div>
  );
}
