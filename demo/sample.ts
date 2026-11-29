import type { AddressRef, InternalTransaction, WalletTransaction } from '../src/types.js';

const address = (body: string) => `0x${body.replace(/^0x/, '').padEnd(40, '0').slice(0, 40)}`;
const hash = (id: number) => `0x${id.toString(16).padStart(64, '0')}`;
const at = (day: number, hour: number, minute: number) => Date.UTC(2026, 10, day, hour, minute);

export const wallet: AddressRef = {
  address: '0x81B24a7C3e91d04F5a0cE6B77d2A18c44E91a0D4',
  label: 'primary.eth',
};

export const emptyWallet: AddressRef = {
  address: address('d00'),
  label: 'spare.eth',
};

const coinbase: AddressRef = {
  address: '0x71660c4005BA85c37ccec55d0C4493E66Fe775d3',
  label: 'Coinbase',
};
const alice: AddressRef = { address: address('a11ce'), label: 'alice.eth' };
const bob: AddressRef = { address: address('b0b'), label: 'bob.eth' };
const router: AddressRef = {
  address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
  label: 'Uniswap Router',
};
const weth: AddressRef = {
  address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  label: 'WETH',
};
const pool: AddressRef = {
  address: '0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640',
  label: 'USDC/ETH pool',
};
const quoter: AddressRef = {
  address: '0x61fFE014bA17989E743c5F6cB21bF9697530B21e',
  label: 'Uniswap Quoter',
};
const seaport: AddressRef = {
  address: '0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC',
  label: 'OpenSea',
};
const fees: AddressRef = { address: address('fee'), label: 'OpenSea fees' };
const ens: AddressRef = { address: address('e45'), label: 'ENS Registrar' };
const lido: AddressRef = {
  address: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
  label: 'Lido',
};
const usdc = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

const deposit = hash(1);
const usdcIn = hash(2);
const rent = hash(3);
const swap = hash(4);
const toBob = hash(6);
const sale = hash(7);
const register = hash(8);
const stake = hash(9);
const failedSwap = hash(11);
const refund = hash(12);
const self = hash(13);
const deploy = hash(14);
const repaid = hash(15);

const fee = (amount: string, usdValue: number) => ({ symbol: 'ETH', amount, usdValue });

export const transactions: WalletTransaction[] = [
  {
    hash: deposit,
    timestamp: at(2, 15, 4),
    blockNumber: 21400012,
    from: coinbase,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'ETH', amount: '2.4', usdValue: 7680 },
    status: 'success',
    method: 'transfer',
  },
  {
    hash: usdcIn,
    timestamp: at(2, 15, 6),
    blockNumber: 21400018,
    from: coinbase,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'USDC', amount: '5000', usdValue: 5000, contractAddress: usdc },
    status: 'success',
    method: 'transfer',
    logIndex: 8,
  },
  {
    hash: rent,
    timestamp: at(5, 11, 20),
    blockNumber: 21422110,
    from: wallet,
    to: alice,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.25', usdValue: 800 },
    fee: fee('0.00042', 1.34),
    status: 'success',
    method: 'transfer',
  },
  {
    hash: swap,
    timestamp: at(8, 16, 42),
    blockNumber: 21448002,
    from: wallet,
    to: router,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '1', usdValue: 3200 },
    fee: fee('0.0042', 13.44),
    status: 'success',
    method: 'swapExactETHForTokens',
  },
  {
    hash: swap,
    timestamp: at(8, 16, 42),
    blockNumber: 21448002,
    from: pool,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'USDC', amount: '2840.55', usdValue: 2840.55, contractAddress: usdc },
    status: 'success',
    method: 'swapExactETHForTokens',
    logIndex: 12,
  },
  {
    hash: toBob,
    timestamp: at(11, 9, 5),
    blockNumber: 21469040,
    from: wallet,
    to: bob,
    direction: 'out',
    asset: { symbol: 'USDC', amount: '800', usdValue: 800, contractAddress: usdc },
    fee: fee('0.0009', 2.88),
    status: 'success',
    method: 'transfer',
    logIndex: 3,
  },
  {
    hash: sale,
    timestamp: at(13, 19, 30),
    blockNumber: 21488011,
    from: seaport,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'ETH', amount: '0.42', usdValue: 1344 },
    status: 'success',
    method: 'fulfillOrder',
  },
  {
    hash: deploy,
    timestamp: at(16, 14, 2),
    blockNumber: 21501004,
    from: wallet,
    to: null,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.02', usdValue: 64 },
    fee: fee('0.0051', 16.32),
    status: 'success',
    method: 'contract creation',
  },
  {
    hash: register,
    timestamp: at(15, 13, 10),
    blockNumber: 21496088,
    from: wallet,
    to: ens,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.05', usdValue: 160 },
    fee: fee('0.0018', 5.76),
    status: 'success',
    method: 'register',
  },
  {
    hash: stake,
    timestamp: at(18, 8, 55),
    blockNumber: 21514020,
    from: wallet,
    to: lido,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.5', usdValue: 1600 },
    fee: fee('0.0024', 7.68),
    status: 'success',
    method: 'submit',
  },
  {
    hash: stake,
    timestamp: at(18, 8, 55),
    blockNumber: 21514020,
    from: lido,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'stETH', amount: '0.5', usdValue: 1600, contractAddress: lido.address },
    status: 'success',
    method: 'submit',
    logIndex: 6,
  },
  {
    hash: failedSwap,
    timestamp: at(20, 21, 12),
    blockNumber: 21530077,
    from: wallet,
    to: router,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.2', usdValue: 640 },
    fee: fee('0.0011', 3.52),
    status: 'failed',
    method: 'swapExactETHForTokens',
  },
  {
    hash: refund,
    timestamp: at(22, 10, 18),
    blockNumber: 21541002,
    from: alice,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'ETH', amount: '0.1', usdValue: 320 },
    status: 'success',
    method: 'transfer',
  },
  {
    hash: self,
    timestamp: at(24, 12, 0),
    blockNumber: 21555210,
    from: wallet,
    to: wallet,
    direction: 'self',
    asset: { symbol: 'ETH', amount: '0.01', usdValue: 32 },
    fee: fee('0.00021', 0.67),
    status: 'success',
    method: 'transfer',
  },
  {
    hash: repaid,
    timestamp: at(27, 17, 40),
    blockNumber: 21577033,
    from: bob,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'USDC', amount: '200', usdValue: 200, contractAddress: usdc },
    status: 'success',
    method: 'transfer',
    logIndex: 2,
  },
];

export const internalTransactions: InternalTransaction[] = [
  {
    parentHash: swap,
    timestamp: at(8, 16, 42),
    traceAddress: [0],
    callType: 'call',
    from: wallet,
    to: router,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '1', usdValue: 3200 },
    success: true,
    gasUsed: 84211,
  },
  {
    parentHash: swap,
    timestamp: at(8, 16, 42),
    traceAddress: [0, 0],
    callType: 'call',
    from: router,
    to: weth,
    direction: 'routed',
    asset: { symbol: 'ETH', amount: '1', usdValue: 3200 },
    success: true,
    gasUsed: 42110,
  },
  {
    parentHash: swap,
    timestamp: at(8, 16, 42),
    traceAddress: [1],
    callType: 'staticcall',
    from: router,
    to: quoter,
    direction: 'routed',
    asset: { symbol: 'ETH', amount: '0' },
    success: true,
    gasUsed: 18340,
  },
  {
    parentHash: sale,
    timestamp: at(13, 19, 30),
    traceAddress: [0],
    callType: 'call',
    from: seaport,
    to: wallet,
    direction: 'in',
    asset: { symbol: 'ETH', amount: '0.42', usdValue: 1344 },
    success: true,
    gasUsed: 61002,
  },
  {
    parentHash: sale,
    timestamp: at(13, 19, 30),
    traceAddress: [1],
    callType: 'call',
    from: seaport,
    to: fees,
    direction: 'routed',
    asset: { symbol: 'ETH', amount: '0.021', usdValue: 67.2 },
    success: true,
    gasUsed: 22410,
  },
  {
    parentHash: stake,
    timestamp: at(18, 8, 55),
    traceAddress: [0],
    callType: 'call',
    from: wallet,
    to: lido,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.5', usdValue: 1600 },
    success: true,
    gasUsed: 99014,
  },
  {
    parentHash: failedSwap,
    timestamp: at(20, 21, 12),
    traceAddress: [0],
    callType: 'call',
    from: wallet,
    to: router,
    direction: 'out',
    asset: { symbol: 'ETH', amount: '0.2', usdValue: 640 },
    success: false,
    gasUsed: 210440,
  },
];
