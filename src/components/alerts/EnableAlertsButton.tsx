'use client';

import React, { useState } from 'react';
import { Bell, BellRing, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAlerts } from '@/hooks/useAlerts';

export function EnableAlertsButton() {
  const { alertsUnlocked, enableAlerts } = useAlerts();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await enableAlerts();
    } finally {
      setBusy(false);
    }
  };

  if (alertsUnlocked) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={handleClick}
        aria-label="Test alerts"
        data-testid="enable-alerts-btn"
      >
        <Check className="h-3.5 w-3.5 text-emerald-400" />
        <span className="hidden sm:inline">Alerts Active</span>
      </Button>
    );
  }

  return (
    <Button
      variant="default"
      size="sm"
      disabled={busy}
      onClick={handleClick}
      data-testid="enable-alerts-btn"
    >
      {busy ? <BellRing className="h-3.5 w-3.5 animate-pulse" /> : <Bell className="h-3.5 w-3.5" />}
      <span>Enable Alerts</span>
    </Button>
  );
}

