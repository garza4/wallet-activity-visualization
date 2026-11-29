import { describe, expect, it } from 'vitest';
import {
  mapInternal,
  mapTokenTransfer,
  mapTransaction,
  parseWalletQuery,
  pickEnsAddress,
  readPage,
} from './mapActivity.js';
import { fromUnits } from './units.js';

const wallet = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';

describe('fromUnits', () => {
  it('converts wei and token base units without floating point', () => {
    expect(fromUnits('500000000000000', 18)).toBe('0.0005');
    expect(fromUnits('1500000', 6)).toBe('1.5');
    expect(fromUnits('0', 18)).toBe('0');
    expect(fromUnits('100', 0)).toBe('100');
    expect(fromUnits('1.5', 18)).toBeNull();
  });
});

describe('parseWalletQuery', () => {
  it('accepts an address, an ENS name, and an explorer URL', () => {
    expect(parseWalletQuery('  vitalik.eth ')).toEqual({ kind: 'name', name: 'vitalik.eth' });
    expect(parseWalletQuery(`https://etherscan.io/address/${wallet}`)).toEqual({ kind: 'address', address: wallet });
    expect(parseWalletQuery('not a wallet')).toEqual({ kind: 'invalid' });
  });
});

describe('pickEnsAddress', () => {
  it('returns the address whose ENS name matches', () => {
    expect(
      pickEnsAddress(
        [
          { address_hash: '0x1111111111111111111111111111111111111111', name: 'other.eth' },
          {
            address_hash: wallet,
            ens_info: { name: 'vitalik.eth' },
          },
        ],
        'Vitalik.eth',
      ),
    ).toBe(wallet);
    expect(pickEnsAddress([{ address_hash: wallet, ens_info: { name: 'other.eth' } }], 'vitalik.eth')).toBeNull();
  });
});

describe('mapTransaction', () => {
  it('maps a received native transfer and prices it from the historic rate', () => {
    const tx = mapTransaction(
      {
        hash: `0x${'ab'.repeat(32)}`,
        value: '500000000000000',
        timestamp: '2026-11-29T20:11:35.000000Z',
        status: 'ok',
        method: '0x48656c6c',
        block_number: 26523222,
        exchange_rate: '1636.01',
        historic_exchange_rate: '2000',
        from: { hash: '0x7e2dE15693687bB6303A38cAB9d52eDb5871951f', ens_domain_name: null, name: null },
        to: { hash: wallet, ens_domain_name: 'vitalik.eth', name: null },
        fee: { type: 'actual', value: '3086745636880' },
      },
      wallet,
      'ETH',
    );
    expect(tx).toMatchObject({
      direction: 'in',
      status: 'success',
      method: '0x48656c6c',
      blockNumber: 26523222,
      asset: { symbol: 'ETH', amount: '0.0005', usdValue: 1 },
      fee: { symbol: 'ETH', amount: '0.00000308674563688' },
      to: { address: wallet, label: 'vitalik.eth' },
    });
  });

  it('skips zero-value calls and keeps a failed send', () => {
    expect(
      mapTransaction(
        {
          hash: `0x${'11'.repeat(32)}`,
          value: '0',
          timestamp: '2026-11-29T20:11:35.000000Z',
          status: 'ok',
          from: { hash: wallet },
          to: { hash: '0x1111111111111111111111111111111111111111' },
        },
        wallet,
        'ETH',
      ),
    ).toBeNull();

    const failed = mapTransaction(
      {
        hash: `0x${'22'.repeat(32)}`,
        value: '1000000000000000000',
        timestamp: '2026-11-29T20:11:35.000000Z',
        status: 'error',
        from: { hash: wallet },
        to: { hash: '0x1111111111111111111111111111111111111111' },
      },
      wallet,
      'ETH',
    );
    expect(failed).toMatchObject({ direction: 'out', status: 'failed', asset: { amount: '1' } });
  });

  it('uses the decoded method and a contract creation destination', () => {
    const tx = mapTransaction(
      {
        hash: `0x${'33'.repeat(32)}`,
        value: '20000000000000000',
        timestamp: '2026-11-29T20:11:35.000000Z',
        status: 'ok',
        method: '0x60806040',
        decoded_input: { method_call: 'Contract Creation' },
        from: { hash: wallet, name: 'Sender' },
        to: null,
        created_contract: { hash: '0x2222222222222222222222222222222222222222', name: 'New Contract' },
      },
      wallet,
      'ETH',
    );
    expect(tx).toMatchObject({
      method: 'Contract Creation',
      direction: 'out',
      to: { address: '0x2222222222222222222222222222222222222222', label: 'New Contract' },
    });
  });
});

describe('mapTokenTransfer', () => {
  it('scales ERC-20 amounts and keeps the log index', () => {
    const tx = mapTokenTransfer(
      {
        transaction_hash: `0x${'44'.repeat(32)}`,
        block_number: 100,
        log_index: 12,
        timestamp: '2026-11-02T15:04:00.000Z',
        token_type: 'ERC-20',
        method: '0xa9059cbb',
        from: { hash: wallet, name: 'Treasury' },
        to: { hash: '0x3333333333333333333333333333333333333333', ens_domain_name: 'bob.eth' },
        token: {
          address_hash: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          symbol: 'USDC',
          decimals: '6',
          type: 'ERC-20',
          exchange_rate: '1',
        },
        total: { decimals: '6', value: '5000000' },
      },
      wallet,
    );
    expect(tx).toMatchObject({
      direction: 'out',
      logIndex: 12,
      asset: {
        symbol: 'USDC',
        amount: '5',
        usdValue: 5,
        contractAddress: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      },
      to: { label: 'bob.eth' },
    });
  });

  it('ignores NFTs', () => {
    expect(
      mapTokenTransfer(
        {
          transaction_hash: `0x${'55'.repeat(32)}`,
          timestamp: '2026-11-02T15:04:00.000Z',
          token_type: 'ERC-721',
          from: { hash: wallet },
          to: { hash: '0x3333333333333333333333333333333333333333' },
          total: { decimals: '0', value: '1' },
          token: { symbol: 'BAYC', decimals: '0', type: 'ERC-721' },
        },
        wallet,
      ),
    ).toBeNull();
  });
});

describe('mapInternal', () => {
  it('maps a value-bearing call and skips a zero-value one', () => {
    const call = mapInternal(
      {
        transaction_hash: `0x${'66'.repeat(32)}`,
        value: '420000000000000000',
        timestamp: '2026-11-04T18:22:00.000Z',
        type: 'call',
        success: true,
        index: 3,
        block_number: 50,
        from: { hash: '0x4444444444444444444444444444444444444444', name: 'Seaport' },
        to: { hash: wallet, ens_domain_name: 'vitalik.eth' },
      },
      wallet,
      'ETH',
    );
    expect(call).toMatchObject({
      id: `0x${'66'.repeat(32)}:3`,
      parentHash: `0x${'66'.repeat(32)}`,
      traceAddress: [3],
      callType: 'call',
      direction: 'in',
      success: true,
      asset: { amount: '0.42', symbol: 'ETH' },
    });
    expect(
      mapInternal(
        {
          transaction_hash: `0x${'77'.repeat(32)}`,
          value: '0',
          timestamp: '2026-11-04T18:22:00.000Z',
          type: 'staticcall',
          success: true,
          index: 0,
          from: { hash: wallet },
          to: { hash: '0x4444444444444444444444444444444444444444' },
        },
        wallet,
        'ETH',
      ),
    ).toBeNull();
  });

  it('skips an unknown call type', () => {
    expect(
      mapInternal(
        {
          transaction_hash: `0x${'88'.repeat(32)}`,
          value: '1',
          timestamp: '2026-11-04T18:22:00.000Z',
          type: 'invalid',
          success: false,
          index: 0,
          from: { hash: wallet },
          to: { hash: '0x4444444444444444444444444444444444444444' },
        },
        wallet,
        'ETH',
      ),
    ).toBeNull();
  });
});

describe('readPage', () => {
  it('reads items and the next cursor', () => {
    expect(readPage({ items: [{ hash: '0x1' }], next_page_params: { block_number: 10, index: 2 } })).toEqual({
      items: [{ hash: '0x1' }],
      next: { block_number: '10', index: '2' },
    });
    expect(readPage({ items: [] })).toEqual({ items: [], next: null });
    expect(readPage(null)).toBeNull();
  });
});
