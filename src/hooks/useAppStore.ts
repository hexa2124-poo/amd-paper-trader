'use client';

import { create } from 'zustand';
import { getInstrumentById, MAX_WATCHLIST_INSTRUMENTS } from '@config/instruments';
import { StrategyConfig } from '@config/strategy';
import { dispatchAlertEvent } from '@/lib/notify/events';
import { AlertEventType } from '@/lib/notify/sound';
import {
  closeTradeManually,
  createInitialAccountState,
  evaluateTradeOnCandle,
  markToMarketTrade,
  openPaperTrade,
  PaperAccountState,
  PaperTrade,
} from '@/lib/paper';
import {
  AlertLogEntry,
  createDefaultBundle,
  loadPersistedBundle,
  NotificationSettings,
  PersistedAppBundle,
  savePersistedBundle,
} from '@/lib/paper/store';
import { Candle, ProposedLevels } from '@/lib/strategy/types';
import { addCoins } from '@/lib/utils/money';

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  type: AlertEventType;
  createdAt: number;
}

interface AppStoreState extends PersistedAppBundle {
  hydrated: boolean;
  alertsUnlocked: boolean;
  toasts: ToastItem[];
  alertDrawerOpen: boolean;
  usdInrSource: string;
  usdInrUpdatedAt: number | null;
  hydrate: () => Promise<void>;
  setAlertsUnlocked: (unlocked: boolean) => void;
  setAlertDrawerOpen: (open: boolean) => void;
  dismissToast: (id: string) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setUsdInrRate: (rate: number, source: string, updatedAt: number) => void;
  updateStrategyConfig: (patch: Partial<StrategyConfig>) => void;
  updateAccountSettings: (patch: {
    startingBalanceCoins?: number;
    riskPctPerTrade?: number;
    maxDailyLossPct?: number;
  }) => void;
  updateNotificationSettings: (patch: Partial<NotificationSettings>) => void;
  setWatchlist: (ids: string[]) => void;
  setSlippageOverride: (instrumentId: string, pct: number) => void;
  resetAccount: (startingBalanceCoins?: number) => void;
  importBundle: (bundle: PersistedAppBundle) => void;
  emitAlert: (params: {
    type: AlertEventType;
    title: string;
    body: string;
    instrumentId?: string;
    tradeId?: string;
    url?: string;
    tag?: string;
  }) => Promise<void>;
  takePaperTrade: (params: {
    instrumentId: string;
    levels: ProposedLevels;
    utcDateKey: string;
    openedAt?: number;
    notes?: string;
  }) => Promise<PaperTrade | null>;
  processLiveCandleForTrades: (instrumentId: string, candle: Candle) => Promise<void>;
  updateLiveMarkPrice: (instrumentId: string, price: number) => void;
  manualCloseTrade: (tradeId: string, closePrice: number) => Promise<void>;
}

const initial = createDefaultBundle();

function persistSnapshot(state: AppStoreState): void {
  const bundle: PersistedAppBundle = {
    version: 1,
    account: state.account,
    strategyConfig: state.strategyConfig,
    watchlist: state.watchlist,
    notifications: state.notifications,
    theme: state.theme,
    slippageOverrides: state.slippageOverrides,
    alertLog: state.alertLog.slice(0, 100),
  };
  void savePersistedBundle(bundle);
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  ...initial,
  hydrated: false,
  alertsUnlocked: false,
  toasts: [],
  alertDrawerOpen: false,
  usdInrSource: 'Default fallback (fetching live...)',
  usdInrUpdatedAt: null,

  hydrate: async () => {
    if (get().hydrated) return;
    const bundle = await loadPersistedBundle();
    set({
      ...bundle,
      hydrated: true,
    });
  },

  setAlertsUnlocked: (unlocked) => set({ alertsUnlocked: unlocked }),
  setAlertDrawerOpen: (open) => set({ alertDrawerOpen: open }),
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  setTheme: (theme) => {
    set({ theme });
    persistSnapshot(get());
  },

  setUsdInrRate: (rate, source, updatedAt) => {
    set((s) => ({
      account: { ...s.account, usdInrRate: rate },
      usdInrSource: source,
      usdInrUpdatedAt: updatedAt,
    }));
    persistSnapshot(get());
  },

  updateStrategyConfig: (patch) => {
    set((s) => ({
      strategyConfig: { ...s.strategyConfig, ...patch },
    }));
    persistSnapshot(get());
  },

  updateAccountSettings: (patch) => {
    set((s) => ({
      account: {
        ...s.account,
        startingBalanceCoins: patch.startingBalanceCoins ?? s.account.startingBalanceCoins,
        riskPctPerTrade: patch.riskPctPerTrade ?? s.account.riskPctPerTrade,
        maxDailyLossPct: patch.maxDailyLossPct ?? s.account.maxDailyLossPct,
      },
    }));
    persistSnapshot(get());
  },

  updateNotificationSettings: (patch) => {
    set((s) => ({
      notifications: { ...s.notifications, ...patch },
    }));
    persistSnapshot(get());
  },

  setWatchlist: (ids) => {
    const clean = Array.from(new Set(ids)).slice(0, MAX_WATCHLIST_INSTRUMENTS);
    if (clean.length === 0) return;
    set({ watchlist: clean });
    persistSnapshot(get());
  },

  setSlippageOverride: (instrumentId, pct) => {
    set((s) => ({
      slippageOverrides: { ...s.slippageOverrides, [instrumentId]: Math.max(0, pct) },
    }));
    persistSnapshot(get());
  },

  resetAccount: (startingBalanceCoins) => {
    const currentStart = startingBalanceCoins ?? get().account.startingBalanceCoins;
    const fresh = createInitialAccountState(currentStart);
    set((s) => ({
      account: {
        ...fresh,
        riskPctPerTrade: s.account.riskPctPerTrade,
        maxDailyLossPct: s.account.maxDailyLossPct,
        usdInrRate: s.account.usdInrRate,
      },
    }));
    persistSnapshot(get());
  },

  importBundle: (bundle) => {
    set({ ...bundle, hydrated: true });
    persistSnapshot(get());
  },

  emitAlert: async ({ type, title, body, instrumentId, tradeId, url, tag }) => {
    const settings = get().notifications;
    const result = await dispatchAlertEvent({
      type,
      title,
      body,
      instrumentId,
      tradeId,
      url,
      tag,
      settings,
    });

    const toast: ToastItem = {
      id: result.entry.id,
      title,
      body,
      type,
      createdAt: result.entry.time,
    };

    set((s) => ({
      alertLog: [result.entry, ...s.alertLog].slice(0, 100),
      toasts: [toast, ...s.toasts].slice(0, 4),
    }));
    persistSnapshot(get());

    setTimeout(() => {
      get().dismissToast(toast.id);
    }, 6000);
  },

  takePaperTrade: async ({ instrumentId, levels, utcDateKey, openedAt, notes }) => {
    const inst = getInstrumentById(instrumentId);
    if (!inst) return null;
    const state = get();
    const slippagePct =
      state.slippageOverrides[instrumentId] ?? inst.defaultSlippagePct;

    const alreadyOpen = state.account.trades.some(
      (t) =>
        t.instrumentId === instrumentId &&
        t.utcDateKey === utcDateKey &&
        (t.status === 'OPEN' || t.status === 'TP1_PARTIAL')
    );
    if (alreadyOpen) return null;

    const opened = openPaperTrade({
      account: state.account,
      instrument: inst,
      levels,
      utcDateKey,
      openedAt: openedAt ?? Date.now(),
      usdInrRate: state.account.usdInrRate,
      slippagePct,
      config: state.strategyConfig,
      notes,
    });

    set({ account: opened.account });
    persistSnapshot(get());

    await get().emitAlert({
      type: 'ENTRY_FILLED',
      title: `Entry Filled: ${inst.symbol} ${levels.direction}`,
      body: `Qty ${opened.trade.quantity} @ ${opened.trade.fillEntryPrice.toFixed(inst.priceDecimals)} | Risk ₹${opened.trade.riskCoins.toFixed(0)}`,
      instrumentId,
      tradeId: opened.trade.id,
      url: '/trades',
    });

    return opened.trade;
  },

  processLiveCandleForTrades: async (instrumentId, candle) => {
    const state = get();
    const openTrades = state.account.trades.filter(
      (t) =>
        t.instrumentId === instrumentId &&
        (t.status === 'OPEN' || t.status === 'TP1_PARTIAL')
    );
    if (openTrades.length === 0) return;

    let balanceCoins = state.account.balanceCoins;
    const updatedTrades = [...state.account.trades];
    const emitted: Array<{
      type: AlertEventType;
      title: string;
      body: string;
      tradeId: string;
    }> = [];

    for (const openTrade of openTrades) {
      if (candle.time < openTrade.openedAt - 60_000) continue;
      const res = evaluateTradeOnCandle(
        openTrade,
        candle,
        state.account.usdInrRate,
        state.strategyConfig
      );

      const idx = updatedTrades.findIndex((t) => t.id === openTrade.id);
      if (idx !== -1) {
        updatedTrades[idx] = res.trade;
      }
      if (res.balanceDeltaCoins !== 0) {
        balanceCoins = addCoins(balanceCoins, res.balanceDeltaCoins);
      }

      for (const ev of res.events) {
        if (ev.type === 'TP1_HIT') {
          emitted.push({
            type: 'TP1_HIT',
            title: `TP1 Partial Hit: ${openTrade.symbol}`,
            body: `Realized +₹${ev.realizedDeltaCoins.toFixed(2)}. SL moved to breakeven.`,
            tradeId: openTrade.id,
          });
        } else if (ev.type === 'TP2_HIT') {
          emitted.push({
            type: 'TP_HIT',
            title: `Take Profit Hit: ${openTrade.symbol}`,
            body: `Closed with net P&L ₹${res.trade.totalPnlCoins.toFixed(2)} (${res.trade.rMultiple}R)`,
            tradeId: openTrade.id,
          });
        } else if (ev.type === 'SL_HIT' || ev.type === 'BREAKEVEN_SL_HIT') {
          emitted.push({
            type: 'SL_HIT',
            title:
              ev.type === 'BREAKEVEN_SL_HIT'
                ? `Breakeven Stop Hit: ${openTrade.symbol}`
                : `Stop Loss Hit: ${openTrade.symbol}`,
            body: `Closed at ${ev.price.toFixed(2)} | Net P&L ₹${res.trade.totalPnlCoins.toFixed(2)}`,
            tradeId: openTrade.id,
          });
        }
      }
    }

    set({
      account: {
        ...state.account,
        balanceCoins,
        trades: updatedTrades,
        lastUpdatedAt: Date.now(),
      },
    });
    persistSnapshot(get());

    for (const item of emitted) {
      await get().emitAlert({
        type: item.type,
        title: item.title,
        body: item.body,
        instrumentId,
        tradeId: item.tradeId,
        url: '/trades',
      });
    }
  },

  updateLiveMarkPrice: (instrumentId, price) => {
    const state = get();
    const hasOpen = state.account.trades.some(
      (t) =>
        t.instrumentId === instrumentId &&
        (t.status === 'OPEN' || t.status === 'TP1_PARTIAL')
    );
    if (!hasOpen) return;

    const updatedTrades = state.account.trades.map((t) => {
      if (t.instrumentId === instrumentId && (t.status === 'OPEN' || t.status === 'TP1_PARTIAL')) {
        return markToMarketTrade(t, price, state.account.usdInrRate);
      }
      return t;
    });

    set({
      account: {
        ...state.account,
        trades: updatedTrades,
      },
    });
  },

  manualCloseTrade: async (tradeId, closePrice) => {
    const state = get();
    const target = state.account.trades.find((t) => t.id === tradeId);
    if (!target || target.status === 'CLOSED') return;

    const closed = closeTradeManually(
      target,
      closePrice,
      Date.now(),
      state.account.usdInrRate,
      'MANUAL'
    );

    set({
      account: {
        ...state.account,
        balanceCoins: addCoins(state.account.balanceCoins, closed.balanceDeltaCoins),
        trades: state.account.trades.map((t) => (t.id === tradeId ? closed.trade : t)),
        lastUpdatedAt: Date.now(),
      },
    });
    persistSnapshot(get());

    await get().emitAlert({
      type: 'MANUAL_CLOSE',
      title: `Manual Close: ${target.symbol}`,
      body: `Closed @ ${closed.trade.closePrice?.toFixed(2) ?? closePrice} | P&L ₹${closed.trade.totalPnlCoins.toFixed(2)}`,
      instrumentId: target.instrumentId,
      tradeId: target.id,
      url: '/trades',
    });
  },
}));
