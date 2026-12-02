export type AssetClass = 'crypto' | 'forex' | 'commodity';

export interface InstrumentDefinition {
  id: string;
  symbol: string;
  displayName: string;
  assetClass: AssetClass;
  quoteCurrency: 'USDT' | 'USD';
  priceDecimals: number;
  qtyDecimals: number;
  defaultSlippagePct: number; // per side, e.g. 0.0002 = 2 bps
  volumeNote: string;
  isDefault: boolean;
  providers: {
    binance?: string;
    bybit?: string;
    kraken?: string;
    yahoo?: string;
    yahooFallback?: string;
    twelvedata?: string;
  };
}

export const MAX_WATCHLIST_INSTRUMENTS = 6;

export const INSTRUMENT_CATALOG: InstrumentDefinition[] = [
  {
    id: 'BTCUSDT',
    symbol: 'BTC/USDT',
    displayName: 'Bitcoin',
    assetClass: 'crypto',
    quoteCurrency: 'USDT',
    priceDecimals: 2,
    qtyDecimals: 5,
    defaultSlippagePct: 0.0002,
    volumeNote: 'Real traded exchange volume',
    isDefault: true,
    providers: {
      binance: 'BTCUSDT',
      bybit: 'BTCUSDT',
      kraken: 'XBTUSDT',
      yahoo: 'BTC-USD',
      twelvedata: 'BTC/USD',
    },
  },
  {
    id: 'EURUSD',
    symbol: 'EUR/USD',
    displayName: 'Euro / US Dollar',
    assetClass: 'forex',
    quoteCurrency: 'USD',
    priceDecimals: 5,
    qtyDecimals: 2,
    defaultSlippagePct: 0.0001,
    volumeNote: 'Tick/proxy volume (spot FX has no centralized volume)',
    isDefault: true,
    providers: {
      yahoo: 'EURUSD=X',
      twelvedata: 'EUR/USD',
    },
  },
  {
    id: 'XAUUSD',
    symbol: 'XAU/USD',
    displayName: 'Gold',
    assetClass: 'commodity',
    quoteCurrency: 'USD',
    priceDecimals: 2,
    qtyDecimals: 3,
    defaultSlippagePct: 0.0002,
    volumeNote: 'Futures/tick proxy volume (GC=F primary, XAUUSD=X fallback)',
    isDefault: true,
    providers: {
      yahoo: 'GC=F',
      yahooFallback: 'XAUUSD=X',
      twelvedata: 'XAU/USD',
    },
  },
  {
    id: 'ETHUSDT',
    symbol: 'ETH/USDT',
    displayName: 'Ethereum',
    assetClass: 'crypto',
    quoteCurrency: 'USDT',
    priceDecimals: 2,
    qtyDecimals: 4,
    defaultSlippagePct: 0.0002,
    volumeNote: 'Real traded exchange volume',
    isDefault: false,
    providers: {
      binance: 'ETHUSDT',
      bybit: 'ETHUSDT',
      kraken: 'ETHUSDT',
      yahoo: 'ETH-USD',
      twelvedata: 'ETH/USD',
    },
  },
  {
    id: 'GBPUSD',
    symbol: 'GBP/USD',
    displayName: 'British Pound / USD',
    assetClass: 'forex',
    quoteCurrency: 'USD',
    priceDecimals: 5,
    qtyDecimals: 2,
    defaultSlippagePct: 0.00015,
    volumeNote: 'Tick/proxy volume (spot FX has no centralized volume)',
    isDefault: false,
    providers: {
      yahoo: 'GBPUSD=X',
      twelvedata: 'GBP/USD',
    },
  },
  {
    id: 'USDJPY',
    symbol: 'USD/JPY',
    displayName: 'US Dollar / Japanese Yen',
    assetClass: 'forex',
    quoteCurrency: 'USD',
    priceDecimals: 3,
    qtyDecimals: 2,
    defaultSlippagePct: 0.00015,
    volumeNote: 'Tick/proxy volume (spot FX has no centralized volume)',
    isDefault: false,
    providers: {
      yahoo: 'USDJPY=X',
      twelvedata: 'USD/JPY',
    },
  },
  {
    id: 'SOLUSDT',
    symbol: 'SOL/USDT',
    displayName: 'Solana',
    assetClass: 'crypto',
    quoteCurrency: 'USDT',
    priceDecimals: 2,
    qtyDecimals: 3,
    defaultSlippagePct: 0.0003,
    volumeNote: 'Real traded exchange volume',
    isDefault: false,
    providers: {
      binance: 'SOLUSDT',
      bybit: 'SOLUSDT',
      kraken: 'SOLUSDT',
      yahoo: 'SOL-USD',
      twelvedata: 'SOL/USD',
    },
  },
];

export const DEFAULT_WATCHLIST_IDS = INSTRUMENT_CATALOG.filter((i) => i.isDefault).map((i) => i.id);

export function getInstrumentById(id: string): InstrumentDefinition | undefined {
  return INSTRUMENT_CATALOG.find((item) => item.id.toUpperCase() === id.toUpperCase());
}

