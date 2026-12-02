import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_WATCHLIST_IDS, getInstrumentById } from '@config/instruments';
import { DEFAULT_STRATEGY_CONFIG } from '@config/strategy';
import { getCandles } from '@/lib/data/router';
import { evaluateAmdDay } from '@/lib/strategy';

/**
 * Phase 2 server-side strategy scanner (disabled unless NEXT_PUBLIC_ENABLE_PHASE2_PUSH=true).
 * Designed to be triggered every 5 minutes by an external free scheduler (cron-job.org / GitHub Actions).
 */
export async function GET(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_ENABLE_PHASE2_PUSH !== 'true') {
    return NextResponse.json(
      {
        enabled: false,
        message: 'Phase 2 background push is disabled. See docs/PHASE2_PUSH.md to enable.',
      },
      { status: 200 }
    );
  }

  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const nowMs = Date.now();
  const results = await Promise.all(
    DEFAULT_WATCHLIST_IDS.map(async (id) => {
      const inst = getInstrumentById(id);
      if (!inst) return null;
      try {
        const res = await getCandles(id, '5m', '3d');
        const evalResult = evaluateAmdDay({
          candles: res.candles,
          nowMs,
          config: DEFAULT_STRATEGY_CONFIG,
        });
        return {
          instrumentId: id,
          state: evalResult.state,
          direction: evalResult.direction,
          setupReady: evalResult.setupReady,
          levels: evalResult.levels,
        };
      } catch (err) {
        return {
          instrumentId: id,
          error: err instanceof Error ? err.message : 'Scan failed',
        };
      }
    })
  );

  return NextResponse.json({
    enabled: true,
    scannedAt: nowMs,
    results: results.filter(Boolean),
  });
}

