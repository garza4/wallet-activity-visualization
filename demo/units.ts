/** Turn an integer base-unit string into a human decimal string. `null` when `raw` is not an integer. */
export function fromUnits(raw: string, decimals: number): string | null {
  if (!/^-?\d+$/.test(raw)) return null;
  const negative = raw.startsWith('-');
  const digits = negative ? raw.slice(1) : raw;
  const value = BigInt(digits);
  const places = Math.max(0, Math.trunc(decimals));
  const scale = 10n ** BigInt(places);
  const whole = value / scale;
  const fraction = value % scale;
  const sign = negative ? '-' : '';
  if (fraction === 0n) return sign + whole.toString();
  const fractionText = fraction.toString().padStart(places, '0').replace(/0+$/, '');
  return `${sign}${whole.toString()}.${fractionText}`;
}

export function isZeroUnits(raw: string): boolean {
  return /^-?0+$/.test(raw);
}
