'use client';

import React, { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatIstTime } from '@/lib/utils/time';

interface EconEvent {
  id: string;
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast: string;
  previous: string;
}

export function EconCalendar() {
  const [events, setEvents] = useState<EconEvent[]>([]);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/calendar')
      .then(async (r) => {
        if (!r.ok) throw new Error('Calendar unavailable');
        return (await r.json()) as { events?: EconEvent[] };
      })
      .then((data) => {
        if (!active) return;
        const list = data.events ?? [];
        if (list.length === 0) setHidden(true);
        else setEvents(list.slice(0, 20));
      })
      .catch(() => {
        if (active) setHidden(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (hidden && !loading) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-primary" />
          <span>Economic Calendar (This Week)</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {loading && <p className="text-muted-foreground">Loading calendar...</p>}
        {events.map((ev) => {
          const ts = Date.parse(ev.date);
          const isHigh = ev.impact.toLowerCase() === 'high';
          return (
            <div
              key={ev.id}
              className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 ${
                isHigh ? 'border-rose-500/40 bg-rose-500/5' : 'bg-background/50'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Badge variant={isHigh ? 'destructive' : 'secondary'}>{ev.country}</Badge>
                  <Badge variant={isHigh ? 'warning' : 'outline'}>{ev.impact}</Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {Number.isFinite(ts) ? formatIstTime(ts, true) : ev.date}
                  </span>
                </div>
                <p className="mt-1 truncate font-medium text-foreground">{ev.title}</p>
              </div>
              <div className="shrink-0 text-right text-[11px] text-muted-foreground">
                {ev.forecast && <p>Fcst: {ev.forecast}</p>}
                {ev.previous && <p>Prev: {ev.previous}</p>}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

