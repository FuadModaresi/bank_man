/**
 * Persistent storage + quota helpers for the offline-first PWA.
 * Financial records stay in encrypted IndexedDB; persistent storage reduces the
 * chance that mobile browsers evict them when device storage is low.
 */

export interface StorageEstimateSummary {
  readonly usageBytes: number;
  readonly quotaBytes: number;
  readonly usagePercent: number;
}

export interface StoragePersistenceState {
  readonly supported: boolean;
  readonly persisted: boolean;
  readonly estimate: StorageEstimateSummary | null;
}

function getStorageManager(): StorageManager | null {
  if (typeof navigator === 'undefined') return null;
  const storage = (navigator as Navigator & { readonly storage?: StorageManager }).storage;
  return storage ?? null;
}

export async function isStoragePersisted(): Promise<boolean> {
  const storage = getStorageManager();
  if (storage === null || typeof storage.persisted !== 'function') return false;
  try {
    return await storage.persisted();
  } catch {
    return false;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  const storage = getStorageManager();
  if (storage === null || typeof storage.persist !== 'function') return false;
  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) {
      return true;
    }
    return await storage.persist();
  } catch {
    return false;
  }
}

export async function getStoragePersistenceState(): Promise<StoragePersistenceState> {
  const storage = getStorageManager();
  if (storage === null) {
    return { supported: false, persisted: false, estimate: null };
  }

  const persisted = await isStoragePersisted();
  let estimate: StorageEstimateSummary | null = null;

  try {
    if (typeof storage.estimate === 'function') {
      const raw = await storage.estimate();
      const usageBytes = typeof raw.usage === 'number' ? raw.usage : 0;
      const quotaBytes = typeof raw.quota === 'number' ? raw.quota : 0;
      estimate = {
        usageBytes,
        quotaBytes,
        usagePercent:
          quotaBytes > 0 ? Math.min(100, (usageBytes / quotaBytes) * 100) : 0,
      };
    }
  } catch {
    estimate = null;
  }

  return { supported: true, persisted, estimate };
}
