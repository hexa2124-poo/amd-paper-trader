import { NextRequest, NextResponse } from 'next/server';
import Parser from 'rss-parser';
import { z } from 'zod';
import { checkRateLimit, withCacheAndDedupe } from '@/lib/utils/cache';

const querySchema = z.object({
  symbol: z.string().min(2).max(20).default('BTCUSDT'),
});

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  snippet: string;
}

function stripHtmlAndTruncate(raw: string, maxLen = 180): string {
  const plain = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 1)}…` : plain;
}

function sanitizeHttpUrl(url: string | undefined): string {
  if (!url) return '#';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

function getFeedUrlsForSymbol(symbol: string): Array<{ source: string; url: string }> {
  const upper = symbol.toUpperCase();
  if (upper.includes('BTC') || upper.includes('ETH') || upper.includes('SOL')) {
    return [
      { source: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/' },
      {
        source: 'Google News',
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(upper.replace('USDT', ' crypto'))}&hl=en-US&gl=US&ceid=US:en`,
      },
    ];
  }
  if (upper.includes('XAU')) {
    return [
      {
        source: 'Yahoo Finance',
        url: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC=F&region=US&lang=en-US',
      },
      {
        source: 'Google News',
        url: 'https://news.google.com/rss/search?q=XAUUSD+OR+gold+price&hl=en-US&gl=US&ceid=US:en',
      },
    ];
  }
  const yahooSym = upper === 'EURUSD' ? 'EURUSD=X' : upper === 'GBPUSD' ? 'GBPUSD=X' : 'USDJPY=X';
  return [
    {
      source: 'Yahoo Finance',
      url: `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(yahooSym)}&region=US&lang=en-US`,
    },
    { source: 'FXStreet', url: 'https://www.fxstreet.com/rss/news' },
    {
      source: 'Google News',
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(upper + ' forex')}&hl=en-US&gl=US&ceid=US:en`,
    },
  ];
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const rl = checkRateLimit(`news:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid symbol parameter' }, { status: 400 });
  }

  const symbol = parsed.data.symbol.toUpperCase();

  try {
    const { data, stale, storedAt } = await withCacheAndDedupe(
      `news:${symbol}`,
      5 * 60_000,
      async () => {
        const parser = new Parser({
          timeout: 8000,
          headers: { 'User-Agent': 'AMD-Paper-Trader/1.0' },
        });
        const feeds = getFeedUrlsForSymbol(symbol);
        const items: NewsItem[] = [];

        for (const feedDef of feeds) {
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            const res = await fetch(feedDef.url, {
              headers: { 'User-Agent': 'AMD-Paper-Trader/1.0' },
              signal: controller.signal,
              cache: 'no-store',
            });
            clearTimeout(timer);
            if (!res.ok) continue;
            const xml = await res.text();
            const feed = await parser.parseString(xml);
            for (const entry of (feed.items ?? []).slice(0, 8)) {
              const title = stripHtmlAndTruncate(entry.title ?? 'Untitled', 140);
              const link = sanitizeHttpUrl(entry.link);
              if (!title || link === '#') continue;
              items.push({
                id: `${feedDef.source}-${link}`,
                title,
                link,
                source: feedDef.source,
                publishedAt: entry.isoDate || entry.pubDate || new Date().toISOString(),
                snippet: stripHtmlAndTruncate(entry.contentSnippet || entry.content || '', 160),
              });
            }
            if (items.length >= 10) break;
          } catch {
            // Try next RSS feed
          }
        }

        if (items.length === 0) {
          throw new Error('No RSS news feeds responded');
        }

        return items
          .sort(
            (a, b) =>
              (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)
          )
          .slice(0, 12);
      }
    );

    return NextResponse.json({
      symbol,
      items: data,
      stale,
      fetchedAt: storedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        symbol,
        items: [],
        unavailable: true,
        error: err instanceof Error ? err.message : 'News unavailable',
      },
      { status: 503 }
    );
  }
}

