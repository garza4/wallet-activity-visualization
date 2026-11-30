# wallet-activity-visualization

React components for a crypto wallet's transfers and internal transactions. Every mark sits on a time axis and keeps the transaction's source, destination, and the rest of its data.

The package is presentational. You pass the activity in. It does not talk to a chain.

Live demo: [wallet-activity-visualization.onrender.com](https://wallet-activity-visualization.onrender.com/)

## Install

```bash
npm install wallet-activity-visualization react react-dom
```

Peer dependency: React 18 or newer. The package is ESM-only.

```tsx
import { WalletActivity, inferDirection } from 'wallet-activity-visualization';
import 'wallet-activity-visualization/style.css';

const wallet = { address: '0xYourWallet', label: 'Treasury' };

export function TreasuryActivity() {
  return (
    <WalletActivity
      wallet={wallet}
      transactions={transfers}
      internalTransactions={traces}
      explorerTxUrl={(hash) => `https://etherscan.io/tx/${hash}`}
      explorerAddressUrl={(address) => `https://etherscan.io/address/${address}`}
    />
  );
}
```

`WalletActivity` draws two temporal views when you pass internal transactions:

- **Transfers** are the economic legs: native value and token transfers. A swap is usually two legs that share a hash. Set `logIndex` on each leg.
- **Internal transactions** are trace-level calls (what explorers list as internal txns). They use the same source, destination, and time encoding. Hovering one highlights the parent transfer, and the other way around.

Top lanes are sources. The center line is the watched wallet. Bottom lanes are destinations. Drag across either chart to zoom both. Double-click a chart, or use Full range, to reset.

The ledger under each chart lists the same events with their time, route, status, and hash. The side panel shows the rest of the transaction: addresses, block, method or call type, trace path, fee, and token contract.

## Direction

Direction is relative to `wallet`:

| Value | Meaning |
| --- | --- |
| `in` | Destination is the wallet |
| `out` | Source is the wallet |
| `self` | Source and destination are both the wallet |
| `routed` | Neither endpoint is the wallet. Common for calls inside a swap |

`inferDirection(walletAddress, from, to)` does this comparison. Addresses are matched case-insensitively. `to: null` is a contract creation.

## Data

Amounts are decimal strings in human units (`"2.4"`, `"2840.55"`), not wei. Timestamps may be unix seconds or unix milliseconds.

```ts
import { inferDirection, type WalletTransaction, type InternalTransaction } from 'wallet-activity-visualization';

const transfers: WalletTransaction[] = rawTransfers.map((tx) => ({
  hash: tx.hash,
  logIndex: tx.logIndex,
  timestamp: tx.timestamp,
  blockNumber: tx.blockNumber,
  from: { address: tx.from, label: tx.fromName },
  to: tx.to ? { address: tx.to, label: tx.toName } : null,
  direction: inferDirection(wallet.address, tx.from, tx.to),
  asset: {
    symbol: tx.symbol,
    amount: tx.amount,
    contractAddress: tx.token,
    usdValue: tx.usd,
  },
  fee: tx.fee ? { symbol: 'ETH', amount: tx.fee } : undefined,
  status: tx.status,
  method: tx.method,
}));

const traces: InternalTransaction[] = rawTraces.map((tx) => ({
  parentHash: tx.parentHash,
  timestamp: tx.timestamp,
  traceAddress: tx.traceAddress,
  callType: tx.callType,
  from: { address: tx.from, label: tx.fromName },
  to: tx.to ? { address: tx.to, label: tx.toName } : null,
  direction: inferDirection(wallet.address, tx.from, tx.to),
  asset: { symbol: tx.symbol ?? 'ETH', amount: tx.value },
  success: tx.success,
  gasUsed: tx.gasUsed,
}));
```

Header nets sum successful transfer legs in the visible time window. Internal calls are left out so a native transfer is not counted twice. Routed and self legs do not change the net. `usdValue`, when present on every non-zero leg in a chart, controls stroke thickness only.

`hideZeroValueInternal` drops internal calls whose amount is `"0"`.

## Compose the pieces

`TemporalFlow`, `ActivityLedger`, and `ActivityInspector` are exported for layouts that do not want the combined view. Build their data with `transactionsToFlowItems` and `internalTransactionsToFlowItems`. `layoutFlow` is the geometry if you need to draw the chart yourself: x is time, and each mark runs from source to destination.

## Theme

`theme` is `"dark"` (the default) or `"light"`. Override the custom properties on `.wav` from your own stylesheet or the `style` prop: `--wav-bg`, `--wav-fg`, `--wav-muted`, `--wav-in`, `--wav-out`, `--wav-self`, `--wav-routed`, `--wav-danger`, `--wav-font`, `--wav-mono`.

Pass `timeZone` (an IANA name such as `"UTC"`) to pin axis and ledger labels. The default is the viewer's zone.

In the Next.js app router, import the component from a client component. The package entry is marked with `'use client'`.

## Sample app

The [live demo](https://wallet-activity-visualization.onrender.com/) is a lookup page. `npm run dev` opens the same page locally. Enter a `0x` address or an ENS name and pick a chain. The page reads recent native transfers, ERC-20 movements, and internal calls that moved the native coin from the public Blockscout index. No API key is required. The result is recent index pages, not a wallet's full history. Load earlier activity asks for the next pages.

Chains in the picker are Ethereum, Optimism, Scroll, Unichain, and zkSync. ENS names are resolved on Ethereum and then looked up on the chain you picked. The built-in sample wallet is still on the page and does not use the network.

## Development

```bash
npm install
npm test
npm run dev
```

`npm run build` writes `dist/` with types and `dist/styles.css`. `npm run build:demo` writes the sample app to `demo/dist`.
