interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  storedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function getCached<T>(key: string): { value: T; storedAt: number; isStale: boolean } | null {
  const entry = store.get(key);
  if (!entry) return null;
  const now = Date.now();
  return {
    value: entry.value as T,
    storedAt: entry.storedAt,
    isStale: now > entry.expiresAt,
  };
}

export function setCached<T>(key: string, value: T, ttlMs: number): void {
  const now = Date.now();
  store.set(key, {
    value,
    storedAt: now,
    expiresAt: now + ttlMs,
  });
}

/**
 * Single-flight cached loader. Deduplicates concurrent upstream requests and falls back
 * to stale cached data if upstream fails.
 */
export async function withCacheAndDedupe<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  allowStaleFallback = true
): Promise<{ data: T; cached: boolean; stale: boolean; storedAt: number }> {
  const existing = getCached<T>(key);
  if (existing && !existing.isStale) {
    return {
      data: existing.value,
      cached: true,
      stale: false,
      storedAt: existing.storedAt,
    };
  }

  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) {
    const data = await running;
    return {
      data,
      cached: false,
      stale: false,
      storedAt: Date.now(),
    };
  }

  const promise = loader()
    .then((data) => {
      setCached(key, data, ttlMs);
      return data;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);

  try {
    const data = await promise;
    return {
      data,
      cached: false,
      stale: false,
      storedAt: Date.now(),
    };
  } catch (err) {
    if (allowStaleFallback && existing) {
      return {
        data: existing.value,
        cached: true,
        stale: true,
        storedAt: existing.storedAt,
      };
    }
    throw err;
  }
}

export function checkRateLimit(
  identifier: string,
  maxRequests = 120,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(identifier);
  if (!bucket || now > bucket.resetAt) {
    const next = { count: 1, resetAt: now + windowMs };
    rateBuckets.set(identifier, next);
    return { allowed: true, remaining: maxRequests - 1, resetAt: next.resetAt };
  }
  bucket.count += 1;
  return {
    allowed: bucket.count <= maxRequests,
    remaining: Math.max(0, maxRequests - bucket.count),
    resetAt: bucket.resetAt,
  };
}

export function clearAllCaches(): void {
  store.clear();
  inflight.clear();
  rateBuckets.clear();
}
