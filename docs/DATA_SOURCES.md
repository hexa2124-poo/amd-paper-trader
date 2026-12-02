# Data Sources, Rate Limits & Fallbacks

**Zero API keys are required.** All endpoints are fetched server-side through Next.js Route Handlers (`/api/*`) with `zod` validation, `8s` timeouts, retry with exponential backoff, in-memory TTL caching, and single-flight request deduplication.

## 1. Market Data Providers

| Asset / Need | Primary (Free, No Key) | Fallbacks | Freshness / Delay | Notes |
|---|---|---|---|---|
| **Crypto Candles** | Binance Vision REST (`https://data-api.binance.vision/api/v3/klines`) | 1) Bybit v5 (`api.bybit.com`)<br>2) Kraken (`api.kraken.com`)<br>3) Yahoo (`BTC-USD`) | Real-time (10s cache on REST) | Automatically switches to Bybit/Kraken if Binance returns HTTP `451`/`403` (regional block). |
| **Crypto Live Ticks** | Binance Vision WebSocket (`wss://data-stream.binance.vision/ws/...`) | Poll `/api/quote` every 5s if WS disconnects/blocked | Real-time (< 1s) | Browser connects directly; auto-reconnects with exponential backoff and marks stale after 30s. |
| **Forex & Gold Candles / Quotes** | Yahoo Finance v8 chart (`https://query1.finance.yahoo.com/v8/finance/chart/{symbol}`) | 1) Yahoo fallback symbol (`XAUUSD=X` for Gold)<br>2) Twelve Data (`TWELVE_DATA_API_KEY`, optional) | **~15–20s delayed** (unofficial) | `GC=F` (Gold futures) gives real volume + 5m/15m history; `EURUSD=X` covers spot Euro. |
| **USD/INR FX Rate** | Open ExchangeRate API (`https://open.er-api.com/v6/latest/USD`) | 1) Frankfurter (`https://api.frankfurter.dev/v1/latest?from=USD&to=INR`)<br>2) Yahoo (`INR=X`) | Cached 10 min | Used to convert all USD/USDT P&L and position sizing into INR Coins. |
| **News Feeds** | RSS via `rss-parser`: CoinDesk, FXStreet, Yahoo Finance RSS, Google News RSS | Cached last good result | Cached 5 min | Strict HTML/script sanitization; no `dangerouslySetInnerHTML`. |
| **Economic Calendar** | ForexFactory JSON (`https://nfs.faireconomy.media/ff_calendar_thisweek.json`) | Hide panel gracefully if unavailable | Cached 15 min | Highlights High-impact USD/EUR/GBP/JPY events. |
| **Crypto Sentiment** | Alternative.me Fear & Greed (`https://api.alternative.me/fng/`) | Hide panel gracefully if unavailable | Cached 15 min | Displays 0–100 index and classification. |

## 2. Caching & Rate Limiting
- **In-memory single-flight dedupe**: Concurrent requests for the exact same cache key share one upstream `fetch`.
- **Per-IP rate limiter**: Protects `/api/*` routes (120 requests / 60s window per client IP) to stay polite to upstream free APIs.
- **Health tracking**: Every upstream call updates latency (ms), last success timestamp, last error, and status (`OK`, `DEGRADED`, `DOWN`) visible in `/api/health` and the Dashboard **Data Status** panel.

