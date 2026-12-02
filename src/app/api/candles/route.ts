import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCandles, getProviderHealthReport } from '@/lib/data/router';
import { checkRateLimit } from '@/lib/utils/cache';

const querySchema = z.object({
  symbol: z.string().min(2).max(20).default('BTCUSDT'),
  interval: z.enum(['1m', '5m', '15m', '1h']).default('5m'),
  range: z
    .string()
    .regex(/^\d{1,3}[dh]$/)
    .default('5d'),
});

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`candles:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid query parameters', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await getCandles(
      parsed.data.symbol,
      parsed.data.interval,
      parsed.data.range
    );
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=20',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Data unavailable';
    return NextResponse.json(
      {
        unavailable: true,
        error: message,
        providerHealth: getProviderHealthReport(),
      },
      { status: 503 }
    );
  }
}

