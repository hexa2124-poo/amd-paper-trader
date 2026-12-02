'use client';

import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload, Volume2 } from 'lucide-react';
import { INSTRUMENT_CATALOG, MAX_WATCHLIST_INSTRUMENTS } from '@config/instruments';
import { EntryMode, SessionMode, SlMode, Tp2Mode } from '@config/strategy';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Switch } from '@/components/ui/inputs';
import { useAppStore } from '@/hooks/useAppStore';
import { playAlertSound, unlockAudioContext } from '@/lib/notify/sound';
import { isVibrationSupported, triggerVibration } from '@/lib/notify/vibrate';
import { isWakeLockSupported } from '@/lib/notify/wakeLock';
import { exportBundleToJson, parseImportedBundle } from '@/lib/paper/store';
import { formatCoinsInr } from '@/lib/utils/money';

export default function SettingsPage() {
  const store = useAppStore();
  const {
    account,
    strategyConfig,
    watchlist,
    notifications,
    theme,
    slippageOverrides,
    setTheme,
    updateAccountSettings,
    updateStrategyConfig,
    updateNotificationSettings,
    setWatchlist,
    setSlippageOverride,
    resetAccount,
    importBundle,
  } = store;

  const [balanceInput, setBalanceInput] = useState(String(account.startingBalanceCoins));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const vibrationSupported = typeof window !== 'undefined' ? isVibrationSupported() : true;
  const wakeLockSupported = typeof window !== 'undefined' ? isWakeLockSupported() : true;

  const toggleInstrument = (id: string) => {
    if (watchlist.includes(id)) {
      if (watchlist.length <= 1) return;
      setWatchlist(watchlist.filter((w) => w !== id));
    } else if (watchlist.length < MAX_WATCHLIST_INSTRUMENTS) {
      setWatchlist([...watchlist, id]);
    }
  };

  const handleExportJson = () => {
    const json = exportBundleToJson({
      version: 1,
      account: store.account,
      strategyConfig: store.strategyConfig,
      watchlist: store.watchlist,
      notifications: store.notifications,
      theme: store.theme,
      slippageOverrides: store.slippageOverrides,
      alertLog: store.alertLog,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amd-paper-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedBundle(text);
      importBundle(parsed);
      setBalanceInput(String(parsed.account.startingBalanceCoins));
      setStatusMsg('Backup imported successfully.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to import JSON');
    }
  };

  const handleReset = () => {
    const num = Number(balanceInput);
    const valid = Number.isFinite(num) && num >= 1000 ? num : 100_000;
    updateAccountSettings({ startingBalanceCoins: valid });
    resetAccount(valid);
    setStatusMsg(`Account reset to ${formatCoinsInr(valid)}.`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Settings & Risk Controls</h1>
        <p className="text-xs text-muted-foreground">
          All settings persist locally in IndexedDB and sync immediately across the dashboard.
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Account & Risk */}
        <Card>
          <CardHeader>
            <CardTitle>Paper Account & Risk Sizing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-medium">Starting Balance (Coins / ₹)</label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min={1000}
                  step={1000}
                  value={balanceInput}
                  onChange={(e) => setBalanceInput(e.target.value)}
                  data-testid="starting-balance-input"
                />
                <Button variant="destructive" onClick={handleReset} data-testid="reset-account-btn">
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Account</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Risk % per Trade</label>
                <Input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.1}
                  value={account.riskPctPerTrade}
                  onChange={(e) =>
                    updateAccountSettings({ riskPctPerTrade: Number(e.target.value) || 1 })
                  }
                  data-testid="risk-pct-input"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Max Daily Loss %</label>
                <Input
                  type="number"
                  min={0.5}
                  max={25}
                  step={0.5}
                  value={strategyConfig.maxDailyLossPct}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 3;
                    updateStrategyConfig({ maxDailyLossPct: v });
                    updateAccountSettings({ maxDailyLossPct: v });
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Strategy Thresholds */}
        <Card>
          <CardHeader>
            <CardTitle>AMD Strategy Parameters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Entry Mode</label>
                <Select
                  value={strategyConfig.entryMode}
                  onChange={(e) =>
                    updateStrategyConfig({ entryMode: e.target.value as EntryMode })
                  }
                >
                  <option value="BOS">BOS (Break of Structure)</option>
                  <option value="POC_RETEST">POC Retest</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Stop Loss Mode</label>
                <Select
                  value={strategyConfig.slMode}
                  onChange={(e) => updateStrategyConfig({ slMode: e.target.value as SlMode })}
                >
                  <option value="POC">Nearer of POC / Sweep (default)</option>
                  <option value="SWEEP_EXTREME">Sweep Extreme + Buffer</option>
                  <option value="ATR">1.5x ATR Stop</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block font-medium">TP2 Target Mode</label>
                <Select
                  value={strategyConfig.tp2Mode}
                  onChange={(e) => updateStrategyConfig({ tp2Mode: e.target.value as Tp2Mode })}
                >
                  <option value="RR">Fixed R:R Target</option>
                  <option value="PDH_PDL">Previous Day High/Low</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Session Clock Mode</label>
                <Select
                  value={strategyConfig.sessionMode}
                  onChange={(e) =>
                    updateStrategyConfig({ sessionMode: e.target.value as SessionMode })
                  }
                >
                  <option value="UTC_FIXED">UTC Fixed (IST +05:30)</option>
                  <option value="IANA_DST">IANA DST-Aware (Tokyo/LDN/NY)</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-medium">Min R:R</label>
                <Input
                  type="number"
                  step={0.1}
                  min={1}
                  value={strategyConfig.minRR}
                  onChange={(e) =>
                    updateStrategyConfig({ minRR: Number(e.target.value) || 2 })
                  }
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Target R:R</label>
                <Input
                  type="number"
                  step={0.5}
                  min={1.5}
                  value={strategyConfig.rrTarget}
                  onChange={(e) =>
                    updateStrategyConfig({ rrTarget: Number(e.target.value) || 3 })
                  }
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Min Sweep %</label>
                <Input
                  type="number"
                  step={0.01}
                  min={0.01}
                  value={strategyConfig.minSweepPct}
                  onChange={(e) =>
                    updateStrategyConfig({ minSweepPct: Number(e.target.value) || 0.05 })
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2">
                <Switch
                  checked={strategyConfig.partialTp1}
                  onCheckedChange={(v) => updateStrategyConfig({ partialTp1: v })}
                />
                <span>Partial 50% exit at TP1 &amp; move SL to BE</span>
              </label>
              <label className="flex items-center gap-2">
                <Switch
                  checked={strategyConfig.conservativeSlFirst}
                  onCheckedChange={(v) => updateStrategyConfig({ conservativeSlFirst: v })}
                />
                <span>Conservative SL-first on same candle</span>
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Notifications & PWA */}
        <Card>
          <CardHeader>
            <CardTitle>Alerts, Sound, Vibration &amp; Theme</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span>Sound Alerts (Web Audio)</span>
              <Switch
                checked={notifications.soundEnabled}
                onCheckedChange={(v) => updateNotificationSettings({ soundEnabled: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <span>Vibration Alerts</span>
                {!vibrationSupported && (
                  <p className="text-[11px] text-amber-400">
                    Not supported on this browser (e.g., iOS Safari). Falling back to sound + notification.
                  </p>
                )}
              </div>
              <Switch
                checked={notifications.vibrationEnabled}
                onCheckedChange={(v) => updateNotificationSettings({ vibrationEnabled: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <span>Keep Screen Awake (Wake Lock)</span>
                {!wakeLockSupported && (
                  <p className="text-[11px] text-muted-foreground">
                    Screen Wake Lock API not supported on this device.
                  </p>
                )}
              </div>
              <Switch
                checked={notifications.keepScreenAwake}
                onCheckedChange={(v) => updateNotificationSettings({ keepScreenAwake: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">
                  Volume ({Math.round(notifications.volume * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={notifications.volume}
                  onChange={(e) =>
                    updateNotificationSettings({ volume: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Tone Preset</label>
                <Select
                  value={notifications.tonePreset}
                  onChange={(e) =>
                    updateNotificationSettings({
                      tonePreset: e.target.value as 'classic' | 'chime' | 'crisp',
                    })
                  }
                >
                  <option value="classic">Classic Synth</option>
                  <option value="chime">Soft Chime</option>
                  <option value="crisp">Crisp Alert</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await unlockAudioContext();
                  playAlertSound('TP_HIT', notifications.volume, notifications.tonePreset);
                  triggerVibration('TP_HIT');
                }}
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Test Sound &amp; Vibrate</span>
              </Button>

              <div className="flex items-center gap-2">
                <span>Theme:</span>
                <Select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
                  className="w-28"
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Watchlist & Backup */}
        <Card>
          <CardHeader>
            <CardTitle>
              Watchlist ({watchlist.length}/{MAX_WATCHLIST_INSTRUMENTS} max) &amp; Backup
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-2">
              {INSTRUMENT_CATALOG.map((inst) => {
                const active = watchlist.includes(inst.id);
                const slipBps = Math.round(
                  (slippageOverrides[inst.id] ?? inst.defaultSlippagePct) * 10_000
                );
                return (
                  <div
                    key={inst.id}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-background/50 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={active}
                        onCheckedChange={() => toggleInstrument(inst.id)}
                        aria-label={`Toggle ${inst.symbol}`}
                      />
                      <div>
                        <p className="font-semibold">{inst.symbol}</p>
                        <p className="text-[10px] text-muted-foreground">{inst.displayName}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">{inst.assetClass}</Badge>
                      <Input
                        type="number"
                        min={0}
                        max={50}
                        className="h-7 w-16 text-xs"
                        value={slipBps}
                        aria-label={`${inst.symbol} slippage bps`}
                        onChange={(e) =>
                          setSlippageOverride(inst.id, (Number(e.target.value) || 0) / 10_000)
                        }
                      />
                      <span className="text-[10px] text-muted-foreground">bps</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Button variant="outline" size="sm" onClick={handleExportJson}>
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON Backup</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import JSON Backup</span>
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={handleImportJson}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

