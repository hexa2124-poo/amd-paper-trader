'use client';

import React, { useEffect, useState } from 'react';
import { ExternalLink, Newspaper } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatIstTime } from '@/lib/utils/time';

interface NewsItem {
  id: string;
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  snippet: string;
}

export function NewsFeed({ symbol }: { symbol: string }) {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/news?symbol=${encodeURIComponent(symbol)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('News unavailable');
        return (await r.json()) as { items?: NewsItem[] };
      })
      .then((data) => {
        if (!active) return;
        setItems(data.items ?? []);
        setUnavailable(false);
      })
      .catch(() => {
        if (!active) return;
        setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Newspaper className="h-4 w-4 text-primary" />
          <span>Market News — {symbol}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {loading && <p className="text-muted-foreground">Loading RSS headlines...</p>}
        {!loading && unavailable && (
          <p className="text-amber-400">News feed temporarily unavailable.</p>
        )}
        {!loading && !unavailable && items.length === 0 && (
          <p className="text-muted-foreground">No recent headlines found.</p>
        )}
        {items.map((item) => {
          const ts = Date.parse(item.publishedAt);
          return (
            <a
              key={item.id}
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-lg border bg-background/50 p-3 transition-colors hover:border-primary/50"
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <Badge variant="secondary">{item.source}</Badge>
                <span className="text-[10px] text-muted-foreground">
                  {Number.isFinite(ts) ? formatIstTime(ts, true) : item.publishedAt}
                </span>
              </div>
              <p className="flex items-start justify-between gap-2 font-semibold text-foreground">
                <span>{item.title}</span>
                <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
              </p>
              {item.snippet && (
                <p className="mt-1 text-[11px] text-muted-foreground">{item.snippet}</p>
              )}
            </a>
          );
        })}
      </CardContent>
    </Card>
  );
}

