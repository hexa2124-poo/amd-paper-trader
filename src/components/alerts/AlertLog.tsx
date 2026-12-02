'use client';

import React from 'react';
import { Bell, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAlerts } from '@/hooks/useAlerts';
import { formatIstTime } from '@/lib/utils/time';

export function AlertLog() {
  const { alertDrawerOpen, setAlertDrawerOpen, alertLog } = useAlerts();

  if (!alertDrawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-label="Alert history"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2 font-semibold">
            <Bell className="h-4 w-4 text-primary" />
            <span>Alert Log ({alertLog.length})</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAlertDrawerOpen(false)}
            aria-label="Close alert drawer"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {alertLog.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No alerts fired yet. Setup triggers, entries, and exits will appear here.
            </p>
          ) : (
            alertLog.map((item) => (
              <div key={item.id} className="rounded-lg border bg-background/60 p-3 text-xs">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <Badge
                    variant={
                      item.type === 'TP_HIT' || item.type === 'TP1_HIT'
                        ? 'success'
                        : item.type === 'SL_HIT' || item.type === 'DAILY_LOSS_LIMIT'
                          ? 'destructive'
                          : 'default'
                    }
                  >
                    {item.type}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    {formatIstTime(item.time, true)}
                  </span>
                </div>
                <p className="font-semibold text-foreground">{item.title}</p>
                <p className="mt-0.5 text-muted-foreground">{item.body}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

