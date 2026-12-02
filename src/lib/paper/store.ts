'use client';

import { openDB, IDBPDatabase } from 'idb';
import { DEFAULT_WATCHLIST_IDS } from '@config/instruments';
import { DEFAULT_STRATEGY_CONFIG, StrategyConfig } from '@config/strategy';
import { createInitialAccountState } from './account';
import { PaperAccountState } from './types';

export interface NotificationSettings {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  pushEnabled: boolean;
  volume: number; // 0..1
  tonePreset: 'classic' | 'chime' | 'crisp';
  keepScreenAwake: boolean;
  autoTakeTrades: boolean;
}

export interface AlertLogEntry {
  id: string;
  time: number;
  type:
    | 'SETUP_READY'
    | 'ENTRY_FILLED'
    | 'TP1_HIT'
    | 'TP_HIT'
    | 'SL_HIT'
    | 'MANUAL_CLOSE'
    | 'DAILY_LOSS_LIMIT'
    | 'SESSION_SOON';
  title: string;
  body: string;
  instrumentId?: string;
  tradeId?: string;
}

export interface PersistedAppBundle {
  version: 1;
  account: PaperAccountState;
  strategyConfig: StrategyConfig;
  watchlist: string[];
  notifications: NotificationSettings;
  theme: 'dark' | 'light';
  slippageOverrides: Record<string, number>;
  alertLog: AlertLogEntry[];
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  soundEnabled: true,
  vibrationEnabled: true,
  pushEnabled: false,
  volume: 0.6,
  tonePreset: 'classic',
  keepScreenAwake: false,
  autoTakeTrades: false,
};

export function createDefaultBundle(): PersistedAppBundle {
  return {
    version: 1,
    account: createInitialAccountState(100_000),
    strategyConfig: DEFAULT_STRATEGY_CONFIG,
    watchlist: [...DEFAULT_WATCHLIST_IDS],
    notifications: { ...DEFAULT_NOTIFICATION_SETTINGS },
    theme: 'dark',
    slippageOverrides: {},
    alertLog: [],
  };
}

const DB_NAME = 'amd-paper-trader-db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const BUNDLE_KEY = 'main_bundle';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }
  return dbPromise;
}

export async function loadPersistedBundle(): Promise<PersistedAppBundle> {
  const fallback = createDefaultBundle();
  try {
    const db = getDb();
    if (!db) return fallback;
    const instance = await db;
    const raw = (await instance.get(STORE_NAME, BUNDLE_KEY)) as Partial<PersistedAppBundle> | undefined;
    if (!raw) return fallback;
    return {
      ...fallback,
      ...raw,
      account: { ...fallback.account, ...(raw.account ?? {}) },
      strategyConfig: {
        ...fallback.strategyConfig,
        ...(raw.strategyConfig ?? {}),
        sessions: {
          ...fallback.strategyConfig.sessions,
          ...(raw.strategyConfig?.sessions ?? {}),
        },
      },
      notifications: { ...fallback.notifications, ...(raw.notifications ?? {}) },
      watchlist: Array.isArray(raw.watchlist) && raw.watchlist.length > 0 ? raw.watchlist : fallback.watchlist,
      alertLog: Array.isArray(raw.alertLog) ? raw.alertLog : [],
    };
  } catch {
    return fallback;
  }
}

export async function savePersistedBundle(bundle: PersistedAppBundle): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const instance = await db;
    await instance.put(STORE_NAME, bundle, BUNDLE_KEY);
  } catch {
    // Ignore storage quota or private-mode IndexedDB errors gracefully
  }
}

export function exportBundleToJson(bundle: PersistedAppBundle): string {
  return JSON.stringify(bundle, null, 2);
}

export function parseImportedBundle(jsonText: string): PersistedAppBundle {
  const parsed = JSON.parse(jsonText) as Partial<PersistedAppBundle>;
  if (!parsed || typeof parsed !== 'object' || !parsed.account) {
    throw new Error('Invalid backup JSON: missing account state');
  }
  const base = createDefaultBundle();
  return {
    ...base,
    ...parsed,
    version: 1,
    account: { ...base.account, ...parsed.account },
    strategyConfig: { ...base.strategyConfig, ...(parsed.strategyConfig ?? {}) },
    notifications: { ...base.notifications, ...(parsed.notifications ?? {}) },
    watchlist:
      Array.isArray(parsed.watchlist) && parsed.watchlist.length > 0
        ? parsed.watchlist.slice(0, 6)
        : base.watchlist,
  };
}
