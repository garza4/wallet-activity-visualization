import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { cx } from '../cx.js';
import { formatSignedQuantity, shortAddress } from '../format.js';
import { internalTransactionsToFlowItems, isZeroValue, transactionsToFlowItems } from '../items.js';
import { netByAsset } from '../summary.js';
import { timeExtent } from '../time.js';
import type {
  ActivitySelection,
  AddressRef,
  DirectionFilter,
  FlowItem,
  InternalTransaction,
  ThemeName,
  WalletTransaction,
} from '../types.js';
import { ActivityInspector } from './ActivityInspector.js';
import { ActivityLedger } from './ActivityLedger.js';
import { TemporalFlow } from './TemporalFlow.js';

const FILTERS: { id: DirectionFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'in', label: 'Received' },
  { id: 'out', label: 'Sent' },
  { id: 'self', label: 'Self' },
  { id: 'routed', label: 'Routed' },
];

export type WalletActivityProps = {
  wallet: AddressRef;
  /** Native and token legs. Several legs may share a hash; set `logIndex` on each. */
  transactions?: readonly WalletTransaction[];
  /** Trace-level calls. Drawn on their own time axis with the same source and destination rules. */
  internalTransactions?: readonly InternalTransaction[];
  theme?: ThemeName;
  className?: string;
  style?: CSSProperties;
  /** IANA zone for axis and ledger labels. Defaults to the viewer's zone. */
  timeZone?: string;
  /** Drop internal calls whose amount is zero. */
  hideZeroValueInternal?: boolean;
  /** Controlled pinned id. Pass `null` when nothing is pinned. */
  selectedId?: string | null;
  onSelect?: (selection: ActivitySelection | null) => void;
  onHover?: (selection: ActivitySelection | null) => void;
  explorerTxUrl?: (hash: string) => string;
  explorerAddressUrl?: (address: string) => string;
};

function selectionOf(item: FlowItem | undefined): ActivitySelection | null {
  if (!item) return null;
  return {
    id: item.id,
    kind: item.kind,
    hash: item.hash,
    parentHash: item.parentHash,
  };
}

function inDomain(item: FlowItem, domain: readonly [number, number]): boolean {
  return item.timestamp >= domain[0] && item.timestamp <= domain[1];
}

export function WalletActivity({
  wallet,
  transactions = [],
  internalTransactions = [],
  theme = 'dark',
  className,
  style,
  timeZone,
  hideZeroValueInternal = false,
  selectedId,
  onSelect,
  onHover,
  explorerTxUrl,
  explorerAddressUrl,
}: WalletActivityProps) {
  const txItems = useMemo(
    () => transactionsToFlowItems(transactions, timeZone),
    [transactions, timeZone],
  );
  const internalItems = useMemo(() => {
    const items = internalTransactionsToFlowItems(internalTransactions, timeZone);
    return hideZeroValueInternal ? items.filter((item) => !isZeroValue(item)) : items;
  }, [internalTransactions, timeZone, hideZeroValueInternal]);
  const allItems = useMemo(() => [...txItems, ...internalItems], [txItems, internalItems]);
  const byId = useMemo(() => new Map(allItems.map((item) => [item.id, item])), [allItems]);

  const [filter, setFilter] = useState<DirectionFilter>('all');
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinState, setPinState] = useState<string | null>(null);
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [seenWallet, setSeenWallet] = useState(wallet.address);

  if (seenWallet !== wallet.address) {
    setSeenWallet(wallet.address);
    setFilter('all');
    setHoverId(null);
    setPinState(null);
    setZoom(null);
  }

  const pinnedId = selectedId !== undefined ? selectedId : pinState;
  const activeId = hoverId ?? pinnedId;

  const fallback = useMemo<[number, number]>(() => {
    const end = Date.now();
    return [end - 7 * 86_400_000, end];
  }, []);
  const fullExtent = useMemo(
    () => timeExtent(allItems.map((item) => item.timestamp)) ?? fallback,
    [allItems, fallback],
  );
  const domain = zoom ?? fullExtent;

  const visibleTx = useMemo(
    () => txItems.filter((item) => (filter === 'all' || item.direction === filter) && inDomain(item, domain)),
    [txItems, filter, domain],
  );
  const visibleInternal = useMemo(
    () =>
      internalItems.filter((item) => (filter === 'all' || item.direction === filter) && inDomain(item, domain)),
    [internalItems, filter, domain],
  );

  const nets = useMemo(
    () => netByAsset(txItems.filter((item) => inDomain(item, domain))),
    [txItems, domain],
  );

  const relatedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeId) return ids;
    const item = byId.get(activeId);
    if (!item) return ids;
    const parent = item.parentHash ?? item.hash;
    for (const other of allItems) {
      if (other.id === item.id) continue;
      if (other.hash === parent || other.parentHash === parent) ids.add(other.id);
    }
    return ids;
  }, [activeId, allItems, byId]);

  const commit = (id: string | null) => {
    if (selectedId === undefined) setPinState(id);
    onSelect?.(selectionOf(id ? byId.get(id) : undefined));
  };

  const hover = (id: string | null) => {
    setHoverId(id);
    onHover?.(selectionOf(id ? byId.get(id) : undefined));
  };

  const select = (id: string) => {
    commit(id === pinnedId ? null : id);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setHoverId(null);
      if (selectedId === undefined) setPinState(null);
      onSelect?.(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect, selectedId]);

  const shown = activeId ? (byId.get(activeId) ?? null) : null;
  const count = (id: DirectionFilter) =>
    id === 'all' ? allItems.length : allItems.filter((item) => item.direction === id).length;
  const showInternal = internalTransactions.length > 0;

  return (
    <section className={cx('wav', className)} data-theme={theme} style={style} data-selected={pinnedId ?? ''}>
      <header className="wav-header">
        <div>
          <p className="wav-kicker">Wallet</p>
          <h2 className="wav-wallet-name">{wallet.label ?? shortAddress(wallet.address)}</h2>
          <p className="wav-address">{wallet.address}</p>
          <p className="wav-meta">
            {txItems.length} {txItems.length === 1 ? 'transfer' : 'transfers'}
            {showInternal
              ? ` · ${internalItems.length} internal ${internalItems.length === 1 ? 'call' : 'calls'}`
              : ''}
          </p>
        </div>
        <div>
          <div className="wav-nets" aria-label="Net change from transfers in view">
            {nets.length === 0 && <span className="wav-net" data-sign="zero">No net change</span>}
            {nets.map((net) => (
              <span
                key={net.symbol}
                className="wav-net"
                data-sign={net.net > 0 ? 'pos' : net.net < 0 ? 'neg' : 'zero'}
              >
                {net.symbol} {formatSignedQuantity(net.net)}
              </span>
            ))}
          </div>
          <p className="wav-net-note">Nets count successful transfers in the time window. Internal calls are separate, so value is not counted twice.</p>
        </div>
      </header>

      <div className="wav-toolbar">
        <div className="wav-filters" role="group" aria-label="Direction">
          {FILTERS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="wav-filter"
              aria-pressed={filter === entry.id}
              onClick={() => setFilter(entry.id)}
            >
              {entry.label}
              <span className="wav-filter-count">{count(entry.id)}</span>
            </button>
          ))}
        </div>
        <ul className="wav-legend">
          <li data-direction="in">Received</li>
          <li data-direction="out">Sent</li>
          <li data-direction="self">Self</li>
          <li data-direction="routed">Routed</li>
          <li data-failed="true">Failed</li>
        </ul>
      </div>
      <p className="wav-hint">
        Drag across either chart to zoom both in time. Double-click a chart to reset. Top lanes are sources and bottom lanes are destinations.
      </p>

      <div className="wav-body">
        <div className="wav-main">
          <section className="wav-section" aria-label="Transfers">
            <TemporalFlow
              wallet={wallet}
              items={visibleTx}
              title="Transfers"
              description="Each line is one sent or received amount at the time it happened, drawn from its source to its destination."
              timeRange={domain}
              timeZone={timeZone}
              zoomed={zoom != null}
              activeId={activeId}
              pinnedId={pinnedId}
              relatedIds={relatedIds}
              onHover={hover}
              onSelect={select}
              onZoom={setZoom}
              emptyLabel="No transfers in this view."
            />
            <ActivityLedger
              items={visibleTx}
              label="Transfers"
              timeZone={timeZone}
              activeId={activeId}
              pinnedId={pinnedId}
              relatedIds={relatedIds}
              onHover={hover}
              onSelect={select}
              emptyLabel="No transfers in this view."
            />
          </section>

          {showInternal && (
            <section className="wav-section" aria-label="Internal transactions">
              <TemporalFlow
                wallet={wallet}
                items={visibleInternal}
                title="Internal transactions"
                description="Call traces inside the wallet's transactions, on the same time scale. A hollow mark on the wallet line means the value did not settle there."
                timeRange={domain}
                timeZone={timeZone}
                zoomed={zoom != null}
                activeId={activeId}
                pinnedId={pinnedId}
                relatedIds={relatedIds}
                onHover={hover}
                onSelect={select}
                onZoom={setZoom}
                emptyLabel="No internal transactions in this view."
              />
              <ActivityLedger
                items={visibleInternal}
                label="Internal transactions"
                timeZone={timeZone}
                activeId={activeId}
                pinnedId={pinnedId}
                relatedIds={relatedIds}
                onHover={hover}
                onSelect={select}
                emptyLabel="No internal transactions in this view."
              />
            </section>
          )}
        </div>

        <ActivityInspector
          item={shown}
          pinned={pinnedId != null && shown?.id === pinnedId}
          previewing={hoverId != null && hoverId !== pinnedId}
          timeZone={timeZone}
          onClear={() => commit(null)}
          explorerTxUrl={explorerTxUrl}
          explorerAddressUrl={explorerAddressUrl}
        />
      </div>
    </section>
  );
}
