import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { WalletActivity } from './components/WalletActivity.js';
import type { InternalTransaction, WalletTransaction } from './types.js';

afterEach(() => cleanup());

const wallet = { address: '0xabc', label: 'primary.eth' };
const depositHash = `0x${'ab'.repeat(32)}`;
const swapHash = `0x${'cd'.repeat(32)}`;

const transactions: WalletTransaction[] = [
  {
    hash: depositHash,
    timestamp: Date.UTC(2026, 10, 2, 15, 4) / 1000,
    blockNumber: 21000000,
    from: { address: `0x${'11'.repeat(20)}`, label: 'Coinbase' },
    to: wallet,
    direction: 'in',
    asset: { symbol: 'ETH', amount: '2.4', usdValue: 7680 },
    status: 'success',
    method: 'transfer',
  },
  {
    hash: swapHash,
    timestamp: Date.UTC(2026, 10, 8, 16, 0),
    from: wallet,
    to: { address: `0x${'22'.repeat(20)}`, label: 'Uniswap Router' },
    direction: 'out',
    asset: { symbol: 'ETH', amount: '1', usdValue: 3200 },
    status: 'failed',
    method: 'swap',
  },
];

const internalTransactions: InternalTransaction[] = [
  {
    parentHash: depositHash,
    timestamp: Date.UTC(2026, 10, 2, 15, 4),
    traceAddress: [1],
    callType: 'staticcall',
    from: { address: `0x${'33'.repeat(20)}`, label: 'Router' },
    to: { address: `0x${'44'.repeat(20)}`, label: 'Quoter' },
    direction: 'routed',
    asset: { symbol: 'ETH', amount: '0' },
    success: true,
  },
];

function renderActivity(props: Partial<ComponentProps<typeof WalletActivity>> = {}) {
  return render(
    <WalletActivity
      wallet={wallet}
      transactions={transactions}
      internalTransactions={internalTransactions}
      timeZone="UTC"
      {...props}
    />,
  );
}

describe('WalletActivity', () => {
  it('shows source, destination, and the transaction data', () => {
    renderActivity();
    expect(screen.getByRole('heading', { name: 'primary.eth' })).toBeTruthy();
    expect(screen.getAllByText('Coinbase').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Uniswap Router/).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /Transfers/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Internal transactions/ })).toBeTruthy();
    expect(screen.getByText(/ETH \+2\.4/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Transaction\. Received 2\.4 ETH/ })[0]!);
    expect(screen.getByText(depositHash)).toBeTruthy();
    expect(screen.getByText('21,000,000')).toBeTruthy();
    expect(screen.getByText('Nov 2, 2026, 3:04 PM')).toBeTruthy();
  });

  it('links an internal call to its parent transfer', () => {
    renderActivity();
    fireEvent.click(screen.getAllByRole('button', { name: /Internal transaction\. Routed/ })[0]!);
    const parents = screen.getAllByRole('button', { name: /Transaction\. Received 2\.4 ETH/ });
    expect(parents.some((element) => element.classList.contains('is-related'))).toBe(true);
    expect(screen.getByText('staticcall')).toBeTruthy();
    expect(screen.getByText(depositHash)).toBeTruthy();
  });

  it('filters by direction and can hide zero-value internal calls', () => {
    const view = renderActivity();
    fireEvent.click(screen.getByRole('button', { name: /^Sent/ }));
    expect(screen.queryAllByRole('button', { name: /Transaction\. Received 2\.4 ETH/ })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /Uniswap Router/ }).length).toBeGreaterThan(0);
    view.unmount();

    renderActivity({ hideZeroValueInternal: true });
    expect(screen.queryByText('Quoter')).toBeNull();
    expect(screen.getByRole('heading', { name: /Internal transactions/ })).toBeTruthy();
  });

  it('renders an empty wallet without an internal section', () => {
    renderActivity({ transactions: [], internalTransactions: [] });
    expect(screen.getAllByText('No transfers in this view.').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: /Internal transactions/ })).toBeNull();
    expect(screen.getByText('No net change')).toBeTruthy();
  });
});
