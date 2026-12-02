# Phase 2: True Background Web Push Alerts (Optional)

By default, **AMD Paper Trader** runs 100% client-side + stateless Next.js API routes with **zero database and zero keys**. Alerts (sound, vibration, Service Worker notifications) work reliably while the app or installed PWA is open or kept awake via Screen Wake Lock, because free browser/PWA tabs may be suspended by iOS/Android OS when completely closed.

When you are ready for **24/7 server-driven Web Push alerts even when the phone screen is off and the app is closed**, follow this guide.

## Architecture
1. Browser subscribes via `PushManager.subscribe({ applicationServerKey })` using your free VAPID public key.
2. Subscription + active watchlist/config are persisted to a free **Upstash Redis** instance (free tier: 10,000 commands/day).
3. A free external scheduler (**cron-job.org** or **GitHub Actions** schedule every 5 minutes) calls `GET /api/cron/scan` with `Authorization: Bearer <CRON_SECRET>`.
4. `/api/cron/scan` fetches recent 5m candles, runs the exact same pure `evaluateAmdDay()` strategy engine from `src/lib/strategy/`, deduplicates per-day events in Redis, and sends Web Push notifications via `web-push`.

> **Note**: Do not rely on Vercel Hobby's built-in cron for 5-minute scans, as Vercel Hobby restricts cron frequency (once per day). External free cron-job.org or GitHub Actions works cleanly on Vercel Hobby.

## Setup Steps
1. Generate free VAPID keys locally:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Create a free Redis database at [Upstash](https://upstash.com/) and copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
3. Add environment variables in Vercel (`vercel env add`):
   - `NEXT_PUBLIC_ENABLE_PHASE2_PUSH=true`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY=...`
   - `VAPID_PRIVATE_KEY=...`
   - `VAPID_SUBJECT=mailto:you@example.com`
   - `CRON_SECRET=<random-32-char-secret>`
   - `UPSTASH_REDIS_REST_URL=...`
   - `UPSTASH_REDIS_REST_TOKEN=...`
4. Configure `cron-job.org` (free) to hit `https://<your-vercel-url>/api/cron/scan` every 5 minutes with header `Authorization: Bearer <CRON_SECRET>`.

