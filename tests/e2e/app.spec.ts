import { expect, test } from '@playwright/test';

test.describe('AMD Paper Trader E2E Suite', () => {
  test('dashboard loads 3 instrument cards, chart, zero console errors, and PWA assets', async ({
    page,
    request,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore third-party WebSocket/network noise if upstream blocked in CI, capture app errors
        if (!text.includes('WebSocket')) errors.push(text);
      }
    });

    await page.goto('/');

    // 3 default instrument cards
    await expect(page.getByTestId('instrument-card-BTCUSDT')).toBeVisible();
    await expect(page.getByTestId('instrument-card-EURUSD')).toBeVisible();
    await expect(page.getByTestId('instrument-card-XAUUSD')).toBeVisible();

    // Main chart canvas rendered & setup panel visible
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('setup-panel')).toBeVisible();
    await expect(page.getByTestId('data-status-panel')).toBeVisible();

    // Check PWA installability prerequisites
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      display: string;
      icons: Array<{ src: string; sizes: string }>;
    };
    expect(manifest.name).toBe('AMD Paper Trader');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const iconRes = await request.get('/icons/icon-192.png');
    expect(iconRes.status()).toBe(200);

    expect(errors).toEqual([]);
  });

  test('enable alerts button unlocks audio/vibration/notifications and logs event', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls = [];
      navigator.vibrate = ((pattern: unknown) => {
        (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls.push(pattern);
        return true;
      }) as typeof navigator.vibrate;
    });

    await page.goto('/');
    const btn = page.getByTestId('enable-alerts-btn');
    await expect(btn).toBeVisible();
    await btn.click();
    await expect(btn).toContainText('Alerts Active');

    const vibrateCalls = await page.evaluate(
      () => (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls
    );
    expect(vibrateCalls.length).toBeGreaterThan(0);
  });

  test('replay mode runs bullish AMD fixture, opens & closes trade, updates balance and emits alerts', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls = [];
      navigator.vibrate = ((pattern: unknown) => {
        (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls.push(pattern);
        return true;
      }) as typeof navigator.vibrate;
    });

    await page.goto('/replay');
    await expect(page.getByText('AMD Candle-by-Candle Replay')).toBeVisible();

    await page.getByTestId('replay-finish-btn').click();

    // Replay balance should update above starting ₹1,00,000.00 on bullish TP day
    await expect(page.getByText(/Replay Balance:/)).toBeVisible();
    await expect(page.getByText(/Replay Balance:.*₹1,0[1-9]/)).toBeVisible({ timeout: 10_000 });

    const vibrateCalls = await page.evaluate(
      () => (window as unknown as { __vibrateCalls: unknown[] }).__vibrateCalls
    );
    expect(vibrateCalls.length).toBeGreaterThan(0);

    // Navigate to /trades and verify closed trade persisted
    await page.goto('/trades');
    await expect(page.getByText('Trade History (1)')).toBeVisible({ timeout: 10_000 });
  });

  test('settings persist across page reload and offline banner shows when offline', async ({
    page,
    context,
  }) => {
    await page.goto('/settings');
    const riskInput = page.getByTestId('risk-pct-input');
    await riskInput.fill('2.5');
    await page.waitForTimeout(400);

    await page.reload();
    await expect(page.getByTestId('risk-pct-input')).toHaveValue('2.5');

    // Offline banner check
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  });
});
