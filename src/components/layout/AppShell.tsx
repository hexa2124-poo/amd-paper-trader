'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Bell,
  CandlestickChart,
  History,
  Moon,
  Newspaper,
  PlayCircle,
  Settings,
  Sun,
  WifiOff,
} from 'lucide-react';
import { AlertLog } from '@/components/alerts/AlertLog';
import { EnableAlertsButton } from '@/components/alerts/EnableAlertsButton';
import { Toasts } from '@/components/alerts/Toasts';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';
import { registerAppServiceWorker } from '@/lib/notify/push';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: CandlestickChart },
  { href: '/trades', label: 'Trades', icon: History },
  { href: '/market', label: 'Market', icon: Newspaper },
  { href: '/backtest', label: 'Backtest', icon: BarChart3 },
  { href: '/replay', label: 'Replay', icon: PlayCircle },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hydrate = useAppStore((s) => s.hydrate);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setUsdInrRate = useAppStore((s) => s.setUsdInrRate);
  const alertLog = useAppStore((s) => s.alertLog);
  const setAlertDrawerOpen = useAppStore((s) => s.setAlertDrawerOpen);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    void hydrate();
    void registerAppServiceWorker();
  }, [hydrate]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    const updateOnline = () => setOffline(!navigator.onLine);
    updateOnline();
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  // Fetch live USD/INR FX rate on boot and every 10 min
  useEffect(() => {
    const fetchFx = async () => {
      try {
        const res = await fetch('/api/fx');
        if (!res.ok) return;
        const data = (await res.json()) as {
          rate?: number;
          source?: string;
          fetchedAt?: number;
        };
        if (typeof data.rate === 'number' && Number.isFinite(data.rate)) {
          setUsdInrRate(data.rate, data.source ?? 'FX API', data.fetchedAt ?? Date.now());
        }
      } catch {
        // Keep last known rate
      }
    };
    void fetchFx();
    const id = setInterval(() => void fetchFx(), 10 * 60_000);
    return () => clearInterval(id);
  }, [setUsdInrRate]);

  return (
    <div className="min-h-screen bg-background pb-20 text-foreground sm:pb-6">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-black text-primary-foreground">
              AMD
            </span>
            <span className="text-sm sm:text-base">Paper Trader</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <EnableAlertsButton />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAlertDrawerOpen(true)}
              aria-label="Open alert log"
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="text-[11px]">{alertLog.length}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {offline && (
          <div
            data-testid="offline-banner"
            className="flex items-center justify-center gap-2 border-t border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300"
          >
            <WifiOff className="h-3.5 w-3.5" />
            <span>You are offline. Live market feeds paused; cached pages & trade log remain available.</span>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 sm:px-6">{children}</main>

      <footer className="mx-auto max-w-7xl px-3 py-4 text-center text-[11px] text-muted-foreground sm:px-6">
        Educational paper-trading tool. Not financial advice. Past performance and backtests do not
        guarantee future results.
      </footer>

      {/* Mobile bottom tab bar */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 border-t bg-card/95 backdrop-blur md:hidden"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
                active ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <AlertLog />
      <Toasts />
    </div>
  );
}

