import { NextRequest, NextResponse } from 'next/server';
import { fetchWithTimeoutAndRetry } from '@/lib/data/normalize';
import { checkRateLimit, withCacheAndDedupe } from '@/lib/utils/cache';

export interface EconomicEventItem {
  id: string;
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast: string;
  previous: string;
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`calendar:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const { data, stale, storedAt } = await withCacheAndDedupe(
      'calendar:ff-thisweek',
      15 * 60_000,
      async () => {
        const res = await fetchWithTimeoutAndRetry(
          'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
          'yahoo',
          { timeoutMs: 8000, retries: 1 }
        );
        const raw = (await res.json()) as unknown;
        if (!Array.isArray(raw)) {
          throw new Error('Economic calendar returned non-array JSON');
        }
        const events: EconomicEventItem[] = raw
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => ({
            id: `${String(item.date ?? idx)}-${String(item.title ?? idx)}`,
            title: String(item.title ?? '').slice(0, 120),
            country: String(item.country ?? '').slice(0, 10),
            date: String(item.date ?? ''),
            impact: String(item.impact ?? 'Low'),
            forecast: String(item.forecast ?? ''),
            previous: String(item.previous ?? ''),
          }))
          .filter((e) => e.title.length > 0 && e.date.length > 0);
        return events;
      }
    );

    return NextResponse.json({
      events: data,
      stale,
      fetchedAt: storedAt,
      source: 'ForexFactory (nfs.faireconomy.media)',
    });
  } catch (err) {
    return NextResponse.json(
      {
        events: [],
        unavailable: true,
        error: err instanceof Error ? err.message : 'Calendar unavailable',
      },
      { status: 503 }
    );
  }
}

