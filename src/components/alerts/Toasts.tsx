'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useAlerts } from '@/hooks/useAlerts';

export function Toasts() {
  const { toasts, dismissToast } = useAlerts();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-16 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 sm:bottom-4"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex items-start justify-between gap-2 rounded-lg border bg-card/95 p-3 text-xs shadow-lg backdrop-blur"
        >
          <div>
            <p className="font-semibold text-foreground">{t.title}</p>
            <p className="mt-0.5 text-muted-foreground">{t.body}</p>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

