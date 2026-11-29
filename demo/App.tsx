import { useEffect, useRef, useState } from 'react';
import type { AddressRef, InternalTransaction, WalletTransaction } from '../src/types.js';
import { WalletActivity } from '../src/index.js';
import { CHAINS, chainById } from './chains.js';
import {
  loadActivity,
  loadEarlier,
  mergeInternals,
  mergeTransactions,
  type ActivityCursors,
} from './loadWallet.js';
import { internalTransactions as sampleInternals, transactions as sampleTransactions, wallet as sampleWallet } from './sample.js';

type Mode = 'empty' | 'live' | 'sample';

const EMPTY_CURSORS: ActivityCursors = { transactions: null, tokens: null, internals: null };

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [hideZero, setHideZero] = useState(false);
  const [chainId, setChainId] = useState(CHAINS[0].id);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<Mode>('empty');
  const [wallet, setWallet] = useState<AddressRef | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [internals, setInternals] = useState<InternalTransaction[]>([]);
  const [cursors, setCursors] = useState<ActivityCursors>(EMPTY_CURSORS);
  const [loading, setLoading] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const request = useRef(0);
  const flight = useRef<AbortController | null>(null);

  function nextSignal(): AbortSignal {
    flight.current?.abort();
    const controller = new AbortController();
    flight.current = controller;
    return controller.signal;
  }

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('sample') === '1') {
      showSample();
      return;
    }
    const address = params.get('address');
    if (!address) return;
    const chain = chainById(params.get('chain')).id;
    setChainId(chain);
    setInput(address);
    void lookup(chain, address);
  }, []);

  function showSample() {
    request.current += 1;
    flight.current?.abort();
    setMode('sample');
    setWallet(sampleWallet);
    setTransactions([]);
    setInternals([]);
    setCursors(EMPTY_CURSORS);
    setLoading(false);
    setLoadingEarlier(false);
    setError(null);
    setWarnings([]);
    writeUrl(chainId, null, true);
  }

  async function lookup(nextChainId: string, query: string) {
    const id = ++request.current;
    const signal = nextSignal();
    setMode('live');
    setLoading(true);
    setLoadingEarlier(false);
    setError(null);
    setWarnings([]);
    setWallet(null);
    setTransactions([]);
    setInternals([]);
    setCursors(EMPTY_CURSORS);
    try {
      const loaded = await loadActivity(chainById(nextChainId), query, signal);
      if (request.current !== id) return;
      setWallet(loaded.wallet);
      setTransactions(loaded.transactions);
      setInternals(loaded.internalTransactions);
      setCursors(loaded.cursors);
      setWarnings(loaded.warnings);
      setInput(loaded.wallet.address);
      writeUrl(nextChainId, loaded.wallet.address, false);
    } catch (caught) {
      if (request.current !== id || isAbort(caught)) return;
      setError(caught instanceof Error ? caught.message : 'Could not load that wallet.');
    } finally {
      if (request.current === id) setLoading(false);
    }
  }

  async function earlier() {
    if (!wallet || loadingEarlier) return;
    const id = ++request.current;
    const signal = nextSignal();
    setLoadingEarlier(true);
    setError(null);
    try {
      const loaded = await loadEarlier(chainById(chainId), wallet.address, cursors, signal);
      if (request.current !== id) return;
      setTransactions((current) => mergeTransactions(current, loaded.transactions));
      setInternals((current) => mergeInternals(current, loaded.internalTransactions));
      setCursors(loaded.cursors);
      setWarnings((current) => [...current, ...loaded.warnings.filter((warning) => !current.includes(warning))]);
    } catch (caught) {
      if (request.current !== id || isAbort(caught)) return;
      setError(caught instanceof Error ? caught.message : 'Could not load earlier activity.');
    } finally {
      if (request.current === id) setLoadingEarlier(false);
    }
  }

  const chain = chainById(chainId);
  const hasMore = Boolean(cursors.transactions || cursors.tokens || cursors.internals);
  const showingSample = mode === 'sample';
  const shownWallet = showingSample ? sampleWallet : wallet;
  const shownTransactions = showingSample ? sampleTransactions : transactions;
  const shownInternals = showingSample ? sampleInternals : internals;

  return (
    <main className="page">
      <header className="mast">
        <p className="eyebrow">wallet-activity-visualization</p>
        <h1>Follow every transfer through time.</h1>
        <p className="lede">
          Enter a wallet address or ENS name. Each mark is one movement of value, placed at the time it happened
          and drawn from its source to its destination. Internal calls that moved value use the same chart.
        </p>
        <form
          className="lookup"
          onSubmit={(event) => {
            event.preventDefault();
            void lookup(chainId, input);
          }}
        >
          <label>
            <span className="lookup-label">Chain</span>
            <select value={chainId} onChange={(event) => setChainId(event.target.value)}>
              {CHAINS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <label className="lookup-address">
            <span className="lookup-label">Wallet</span>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="0x… or name.eth"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Wallet address or ENS name"
            />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? 'Looking up…' : 'Show activity'}
          </button>
        </form>
        <div className="controls">
          <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <label>
            <input type="checkbox" checked={hideZero} onChange={(event) => setHideZero(event.target.checked)} />
            Hide zero-value internal calls
          </label>
          <button type="button" onClick={showSample}>
            Built-in sample
          </button>
        </div>
      </header>
      {error && (
        <p className="banner" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} className="banner" role="status">
          {warning}
        </p>
      ))}
      {loading && <p className="status">Looking up recent transfers, token movements, and internal calls.</p>}
      {shownWallet && (
        <WalletActivity
          key={`${showingSample ? 'sample' : chain.id}:${shownWallet.address}`}
          wallet={shownWallet}
          transactions={shownTransactions}
          internalTransactions={shownInternals}
          theme={theme}
          hideZeroValueInternal={hideZero}
          explorerTxUrl={(hash) =>
            showingSample ? `https://etherscan.io/tx/${hash}` : `${chain.explorer}/tx/${hash}`
          }
          explorerAddressUrl={(address) =>
            showingSample ? `https://etherscan.io/address/${address}` : `${chain.explorer}/address/${address}`
          }
        />
      )}
      {mode === 'live' && shownWallet && hasMore && (
        <button type="button" className="more" onClick={() => void earlier()} disabled={loadingEarlier}>
          {loadingEarlier ? 'Loading earlier activity…' : 'Load earlier activity'}
        </button>
      )}
      {mode === 'live' && shownWallet && shownTransactions.length === 0 && shownInternals.length === 0 && (
        <p className="footnote">No recent value transfers on {chain.name} for this address.</p>
      )}
      <p className="footnote">
        {showingSample
          ? 'Built-in sample wallet for November 2026. Amounts are human units and the USD figures are illustrative. This view does not fetch chain data.'
          : `Recent activity is read from the public Blockscout index for ${chain.name}. Amounts are human units. A USD figure is included when that index has a price. Internal calls are the ones that moved the native coin, so a transfer is not counted twice. This page does not use an API key, and it shows recent activity rather than a wallet's full history.`}
      </p>
    </main>
  );
}

function writeUrl(chainId: string, address: string | null, sample: boolean): void {
  const params = new URLSearchParams();
  if (sample) params.set('sample', '1');
  else if (address) {
    params.set('chain', chainId);
    params.set('address', address);
  }
  const query = params.toString();
  window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
