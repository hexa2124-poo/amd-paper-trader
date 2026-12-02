import { NextRequest, NextResponse } from 'next/server';
import { fetchWithTimeoutAndRetry } from '@/lib/data/normalize';
import { checkRateLimit, withCacheAndDedupe } from '@/lib/utils/cache';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`sentiment:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const { data, stale, storedAt } = await withCacheAndDedupe(
      'sentiment:fng',
      15 * 60_000,
      async () => {
        const res = await fetchWithTimeoutAndRetry(
          'https://api.alternative.me/fng/?limit=2',
          'binance',
          { timeoutMs: 8000, retries: 1 }
        );
        const json = (await res.json()) as {
          data?: Array<{
            value?: string;
            value_classification?: string;
            timestamp?: string;
          }>;
        };
        const latest = json.data?.[0];
        const value = Number(latest?.value);
        if (!latest || !Number.isFinite(value)) {
          throw new Error('Malformed Fear & Greed response');
        }
        return {
          value,
          classification: String(latest.value_classification ?? 'Neutral'),
          timestampMs: Number(latest.timestamp ?? 0) * 1000 || Date.now(),
          previousValue: json.data?.[1]?.value ? Number(json.data[1].value) : null,
          source: 'Alternative.me Fear & Greed',
        };
      }
    );

    return NextResponse.json({
      ...data,
      stale,
      fetchedAt: storedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        unavailable: true,
        error: err instanceof Error ? err.message : 'Sentiment unavailable',
      },
      { status: 503 }
    );
  }
}

