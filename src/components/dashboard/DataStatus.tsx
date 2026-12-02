'use client';

import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ProviderHealthEntry } from '@/lib/data/normalize';

export function DataStatus() {
  const [providers, setProviders] = useState<ProviderHealthEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHealth = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as { providers?: ProviderHealthEntry[] };
        setProviders(data.providers ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
    const id = setInterval(() => void loadHealth(), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <Card data-testid="data-status-panel">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="flex items-center gap-2 text-xs font-semibold">
          <Activity className="h-3.5 w-3.5 text-primary" />
          <span>Data Provider Status (Zero-Key Free Feeds)</span>
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={loadHealth} aria-label="Refresh provider health">
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </CardHeader>
      <CardContent className="pt-1">
        <div className="flex flex-wrap gap-2">
          {providers.map((p) => (
            <div
              key={p.provider}
              className="flex items-center gap-1.5 rounded-md border bg-background/50 px-2 py-1 text-[11px]"
              title={p.lastError ?? 'Healthy'}
            >
              <span className="font-medium capitalize">{p.provider}</span>
              <Badge
                variant={
                  p.status === 'OK'
                    ? 'success'
                    : p.status === 'DEGRADED'
                      ? 'warning'
                      : p.status === 'UNCONFIGURED'
                        ? 'secondary'
                        : 'destructive'
                }
                className="px-1.5 py-0 text-[10px]"
              >
                {p.status}
              </Badge>
              {p.latencyMs !== null && (
                <span className="text-[10px] text-muted-foreground">{p.latencyMs}ms</span>
              )}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Forex/Gold data: ~15–20 s delayed (free source). Crypto: real-time.
        </p>
      </CardContent>
    </Card>
  );
}

