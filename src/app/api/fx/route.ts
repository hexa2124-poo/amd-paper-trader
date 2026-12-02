import { NextRequest, NextResponse } from 'next/server';
import { getUsdInrRate } from '@/lib/data/router';
import { checkRateLimit } from '@/lib/utils/cache';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`fx:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const fx = await getUsdInrRate();
    return NextResponse.json(fx, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'FX rate unavailable';
    return NextResponse.json({ unavailable: true, error: message }, { status: 503 });
  }
}

