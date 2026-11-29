import type { TransferDirection } from './types.js';

export function sameAddress(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Classify a transfer against the watched wallet. Comparison is case-insensitive. */
export function inferDirection(
  walletAddress: string,
  from: string,
  to: string | null,
): TransferDirection {
  const fromWallet = sameAddress(from, walletAddress);
  const toWallet = to != null && sameAddress(to, walletAddress);
  if (fromWallet && toWallet) return 'self';
  if (toWallet) return 'in';
  if (fromWallet) return 'out';
  return 'routed';
}

export function directionLabel(direction: TransferDirection): string {
  switch (direction) {
    case 'in':
      return 'Received';
    case 'out':
      return 'Sent';
    case 'self':
      return 'Self';
    case 'routed':
      return 'Routed';
  }
}
