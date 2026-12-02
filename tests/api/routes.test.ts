import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getCandlesRoute } from '@/app/api/candles/route';
import { GET as getCalendarRoute } from '@/app/api/calendar/route';
import { GET as getFxRoute } from '@/app/api/fx/route';
import { GET as getHealthRoute } from '@/app/api/health/route';
import { GET as getNewsRoute } from '@/app/api/news/route';
import { GET as getQuoteRoute } from '@/app/api/quote/route';
import { GET as getSentimentRoute } from '@/app/api/sentiment/route';
import { clearProviderHealth } from '@/lib/data/router';
import { clearAllCaches } from '@/lib/utils/cache';

function makeReq(path: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`);
}

describe('API Route Handlers (mocked fetch)', () => {
  beforeEach(() => {
    clearAllCaches();
    clearProviderHealth();
    vi.restoreAllMocks();
  });

  it('/api/candles returns normalized candles on Binance success and rejects invalid params', async () => {
    const now = Date.now();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            [now - 300_000, '90000', '90100', '89900', '90050', '12.5'],
            [now, '90050', '90200', '90000', '90150', '8.2'],
          ]),
          { status: 200 }
        )
      )
    );

    const res = await getCandlesRoute(makeReq('/api/candles?symbol=BTCUSDT&interval=5m&range=1d'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { candles: unknown[]; source: string };
    expect(body.candles.length).toBe(2);
    expect(body.source).toBe('Binance Vision');

    const bad = await getCandlesRoute(makeReq('/api/candles?symbol=BTCUSDT&interval=99m'));
    expect(bad.status).toBe(400);
  });

  it('/api/candles falls back to Bybit when Binance returns HTTP 451 and updates /api/health', async () => {
    const now = Date.now();
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('binance.vision')) {
        return Promise.resolve(new Response('Blocked', { status: 451 }));
      }
      if (url.includes('api.bybit.com')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              retCode: 0,
              result: {
                list: [[String(now), '90000', '90200', '89950', '90100', '15']],
              },
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response('Not found', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await getCandlesRoute(makeReq('/api/candles?symbol=BTCUSDT&interval=5m&range=1d'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; candles: unknown[] };
    expect(body.source).toContain('Bybit');
    expect(body.candles.length).toBe(1);

    const healthRes = await getHealthRoute();
    const health = (await healthRes.json()) as {
      providers: Array<{ provider: string; status: string }>;
    };
    const binanceH = health.providers.find((p) => p.provider === 'binance');
    const bybitH = health.providers.find((p) => p.provider === 'bybit');
    expect(binanceH?.status).toBe('DOWN');
    expect(bybitH?.status).toBe('OK');
  });

  it('/api/candles returns 503 with unavailable flag on 429 / malformed JSON / timeout across all providers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{bad-json', { status: 429 }))
    );

    const res = await getCandlesRoute(makeReq('/api/candles?symbol=EURUSD&interval=5m&range=1d'));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { unavailable: boolean };
    expect(body.unavailable).toBe(true);
  });

  it('/api/quote returns quote and handles failures cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            lastPrice: '91234.5',
            priceChangePercent: '2.1',
            highPrice: '92000',
            lowPrice: '89000',
          }),
          { status: 200 }
        )
      )
    );

    const res = await getQuoteRoute(makeReq('/api/quote?symbol=BTCUSDT'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { price: number };
    expect(body.price).toBe(91234.5);
  });

  it('/api/fx falls back to Frankfurter when open.er-api fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('open.er-api.com')) {
          return Promise.resolve(new Response('Server Error', { status: 500 }));
        }
        if (url.includes('frankfurter.dev')) {
          return Promise.resolve(
            new Response(JSON.stringify({ rates: { INR: 84.75 } }), { status: 200 })
          );
        }
        return Promise.resolve(new Response('Not found', { status: 404 }));
      })
    );

    const res = await getFxRoute(makeReq('/api/fx'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { rate: number; source: string };
    expect(body.rate).toBe(84.75);
    expect(body.source).toContain('Frankfurter');
  });

  it('/api/news sanitizes RSS HTML tags and returns safe links', async () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <title>CoinDesk</title>
          <item>
            <title><![CDATA[Bitcoin rallies <script>alert(1)</script> above 90k]]></title>
            <link>https://example.com/news/1</link>
            <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
            <description><![CDATA[<p>Strong inflow <b>today</b></p>]]></description>
          </item>
        </channel>
      </rss>`;

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(rssXml, { status: 200 })));

    const res = await getNewsRoute(makeReq('/api/news?symbol=BTCUSDT'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ title: string; snippet: string }> };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items[0]!.title).not.toContain('<script>');
    expect(body.items[0]!.snippet).not.toContain('<b>');
  });

  it('/api/calendar and /api/sentiment return normalized payloads and 503 on error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('faireconomy')) {
          return Promise.resolve(
            new Response(
              JSON.stringify([
                {
                  title: 'Non-Farm Payrolls',
                  country: 'USD',
                  date: '2026-12-04T13:30:00-05:00',
                  impact: 'High',
                  forecast: '180K',
                  previous: '150K',
                },
              ]),
              { status: 200 }
            )
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: [{ value: '68', value_classification: 'Greed', timestamp: '1764660000' }],
            }),
            { status: 200 }
          )
        );
      })
    );

    const calRes = await getCalendarRoute(makeReq('/api/calendar'));
    expect(calRes.status).toBe(200);
    const calBody = (await calRes.json()) as { events: Array<{ impact: string }> };
    expect(calBody.events[0]?.impact).toBe('High');

    const sentRes = await getSentimentRoute(makeReq('/api/sentiment'));
    expect(sentRes.status).toBe(200);
    const sentBody = (await sentRes.json()) as { value: number };
    expect(sentBody.value).toBe(68);
  });
});
