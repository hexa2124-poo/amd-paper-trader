import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getProviderHealthReport, getQuote } from '@/lib/data/router';
import { checkRateLimit } from '@/lib/utils/cache';

const querySchema = z.object({
  symbol: z.string().min(2).max(20).default('BTCUSDT'),
});

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`quote:${ip}`, 180, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid symbol parameter', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const quote = await getQuote(parsed.data.symbol);
    return NextResponse.json(quote, {
      headers: {
        'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=15',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Quote unavailable';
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

