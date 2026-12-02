import Decimal from 'decimal.js';

Decimal.set({ precision: 24, rounding: Decimal.ROUND_HALF_UP });

/**
 * Convert a numeric or string amount in Coins/INR to integer paisa (1 Coin = 100 paisa).
 */
export function toPaisa(coins: number | string | Decimal): number {
  return new Decimal(coins).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Convert integer paisa back to Coins/INR (2 decimal places).
 */
export function fromPaisa(paisa: number): number {
  return new Decimal(paisa).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Round Coins/INR cleanly to paisa precision (2 decimals) without floating point drift.
 */
export function roundCoins(value: number | string | Decimal): number {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Add two Coin amounts with paisa-level precision.
 */
export function addCoins(a: number, b: number): number {
  return fromPaisa(toPaisa(a) + toPaisa(b));
}

/**
 * Subtract two Coin amounts with paisa-level precision.
 */
export function subCoins(a: number, b: number): number {
  return fromPaisa(toPaisa(a) - toPaisa(b));
}

/**
 * Convert a USD/USDT price delta or notional amount into Coins/INR using exact Decimal math.
 */
export function usdToInrCoins(usdAmount: number | string | Decimal, usdInrRate: number): number {
  return new Decimal(usdAmount)
    .times(usdInrRate)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Format Coins / INR using Indian numbering format (e.g., ₹1,00,000.00).
 */
export function formatCoinsInr(coins: number, showSign = false): string {
  const rounded = roundCoins(coins);
  const absFormatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(rounded));

  if (rounded < 0) return `-₹${absFormatted}`;
  if (showSign && rounded > 0) return `+₹${absFormatted}`;
  return `₹${absFormatted}`;
}

/**
 * Format an instrument price to its configured decimal places.
 */
export function formatPrice(price: number, decimals = 2): string {
  if (!Number.isFinite(price)) return '—';
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
