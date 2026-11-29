import { useEffect, useState } from 'react';
import { WalletActivity } from '../src/index.js';
import { emptyWallet, internalTransactions, transactions, wallet } from './sample.js';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [hideZero, setHideZero] = useState(false);
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  return (
    <main className="page">
      <header className="mast">
        <p className="eyebrow">wallet-activity-visualization</p>
        <h1>Follow every transfer through time.</h1>
        <p className="lede">
          Each mark is one movement of value, placed at the time it happened and drawn from its source to its
          destination. Internal calls use the same rules on their own chart.
        </p>
        <div className="controls">
          <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
          <label>
            <input
              type="checkbox"
              checked={hideZero}
              onChange={(event) => setHideZero(event.target.checked)}
            />
            Hide zero-value internal calls
          </label>
          <label>
            <input type="checkbox" checked={empty} onChange={(event) => setEmpty(event.target.checked)} />
            Empty wallet
          </label>
        </div>
      </header>
      <WalletActivity
        wallet={empty ? emptyWallet : wallet}
        transactions={empty ? [] : transactions}
        internalTransactions={empty ? [] : internalTransactions}
        theme={theme}
        hideZeroValueInternal={hideZero}
        explorerTxUrl={(id) => `https://etherscan.io/tx/${id}`}
        explorerAddressUrl={(address) => `https://etherscan.io/address/${address}`}
      />
      <p className="footnote">
        Sample wallet for November 2026. Amounts are human units and the USD figures are illustrative. The
        component does not fetch chain data.
      </p>
    </main>
  );
}
