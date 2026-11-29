import { useEffect, useState } from 'react';
import { directionLabel } from '../direction.js';
import { formatAmount, formatTimestamp, formatUsd, safeHttpUrl } from '../format.js';
import type { DetailField, FlowItem } from '../types.js';

export type ActivityInspectorProps = {
  item: FlowItem | null;
  pinned: boolean;
  previewing: boolean;
  timeZone?: string;
  onClear?: () => void;
  explorerTxUrl?: (hash: string) => string;
  explorerAddressUrl?: (address: string) => string;
};

function fieldHref(
  field: DetailField,
  item: FlowItem,
  explorerTxUrl?: (hash: string) => string,
  explorerAddressUrl?: (address: string) => string,
): string | undefined {
  if (field.link === 'tx') return safeHttpUrl(explorerTxUrl?.(item.hash));
  if (field.link === 'parentTx') return safeHttpUrl(explorerTxUrl?.(item.parentHash ?? item.hash));
  if (field.link === 'address' && field.address) return safeHttpUrl(explorerAddressUrl?.(field.address));
  return undefined;
}

export function ActivityInspector({
  item,
  pinned,
  previewing,
  timeZone,
  onClear,
  explorerTxUrl,
  explorerAddressUrl,
}: ActivityInspectorProps) {
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setCopied(null);
  }, [item?.id]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1400);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy(field: DetailField) {
    if (!field.copyValue || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(field.copyValue);
      setCopied(field.label);
    } catch {
      setCopied(null);
    }
  }

  if (!item) {
    return (
      <aside className="wav-inspector" aria-label="Transaction detail">
        <p className="wav-inspector-kicker">Transaction</p>
        <p className="wav-inspector-empty">
          Hover a transfer to read its source, destination, and on-chain data. Select one to pin it here.
        </p>
      </aside>
    );
  }

  const fields = item.details.filter((field) => field.label !== 'USD' && field.label !== 'Time');
  const state = pinned ? 'Pinned' : previewing ? 'Preview' : 'Selected';

  return (
    <aside
      className="wav-inspector"
      aria-label="Transaction detail"
      data-direction={item.direction}
      data-failed={item.failed ? 'true' : 'false'}
    >
      <div className="wav-inspector-top">
        <p className="wav-inspector-kicker">
          {item.kind === 'internal' ? `Internal · ${item.callType ?? 'call'}` : 'Transfer'}
          {` · ${state}`}
        </p>
        {pinned && onClear && (
          <button type="button" className="wav-text-button" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      <p className="wav-pill" data-direction={item.direction}>
        {directionLabel(item.direction)}
      </p>
      <p className="wav-inspector-amount">{formatAmount(item.asset)}</p>
      {item.asset.usdValue != null && item.asset.usdValue > 0 && (
        <p className="wav-inspector-usd">{formatUsd(item.asset.usdValue)}</p>
      )}
      <p className="wav-inspector-time">{formatTimestamp(item.timestamp, timeZone)}</p>
      {item.failed && <p className="wav-status">Failed</p>}
      {item.direction === 'routed' && (
        <p className="wav-note">This move does not start or end on the watched wallet.</p>
      )}
      {item.direction === 'self' && (
        <p className="wav-note">Source and destination are both the watched wallet.</p>
      )}
      <dl className="wav-fields">
        {fields.map((field) => {
          const href = fieldHref(field, item, explorerTxUrl, explorerAddressUrl);
          return (
            <div className="wav-field" key={field.label}>
              <dt>{field.label}</dt>
              <dd>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer">
                    {field.value}
                  </a>
                ) : (
                  field.value
                )}
                {field.copyValue && (
                  <button
                    type="button"
                    className="wav-copy"
                    aria-label={`Copy ${field.label}`}
                    onClick={() => void copy(field)}
                  >
                    {copied === field.label ? 'Copied' : 'Copy'}
                  </button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
