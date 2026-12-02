'use client';

import React, { useEffect, useState } from 'react';
import { Gauge } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatIstTime } from '@/lib/utils/time';

export function SentimentCard() {
  const [data, setData] = useState<{
    value: number;
    classification: string;
    timestampMs: number;
    source: string;
  } | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/sentiment')
      .then(async (r) => {
        if (!r.ok) throw new Error('unavailable');
        return (await r.json()) as {
          value: number;
          classification: string;
          timestampMs: number;
          source: string;
        };
      })
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setHidden(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (hidden || !data) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-primary" />
          <span>Crypto Fear & Greed Index</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        <div>
          <p className="text-3xl font-bold text-foreground">{data.value}</p>
          <Badge
            variant={
              data.value >= 60 ? 'success' : data.value <= 35 ? 'destructive' : 'warning'
            }
            className="mt-1"
          >
            {data.classification}
          </Badge>
        </div>
        <div className="text-right text-[11px] text-muted-foreground">
          <p>{data.source}</p>
          <p>{formatIstTime(data.timestampMs, true)}</p>
        </div>
      </CardContent>
    </Card>
  );
}

