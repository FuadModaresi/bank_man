/**
 * PWA offline client manager.
 *
 * Registers `/sw.js` (Workbox-generated in production, hand-written dev worker
 * served by `server.ts`), tracks offline readiness and update availability for
 * the UI, and requests persistent storage so mobile browsers are less likely to
 * evict the encrypted IndexedDB database.
 */

import { requestPersistentStorage } from './storagePersistence';

export interface PwaOfflineState {
  readonly supported: boolean;
  readonly registered: boolean;
  readonly offlineReady: boolean;
  readonly updateAvailable: boolean;
  readonly registrationError: string | null;
}

const supportsServiceWorker =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

let state: PwaOfflineState = {
  supported: supportsServiceWorker,
  registered: false,
  offlineReady: false,
  updateAvailable: false,
  registrationError: null,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<PwaOfflineState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export function subscribePwaOffline(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPwaOfflineState(): PwaOfflineState {
  return state;
}

let initStarted = false;
let pendingApply = false;
let registrationRef: ServiceWorkerRegistration | null = null;

export async function initPwaOfflineSupport(): Promise<void> {
  if (initStarted) return;
  initStarted = true;

  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    setState({ supported: false });
    return;
  }

  const hadController = navigator.serviceWorker.controller !== null;

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
    registrationRef = registration;

    setState({
      registered: true,
      offlineReady: hadController || registration.active !== null,
      updateAvailable: registration.waiting !== null && hadController,
    });

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (installing === null) return;
      installing.addEventListener('statechange', () => {
        if (installing.state !== 'installed') return;
        if (navigator.serviceWorker.controller === null) {
          setState({ offlineReady: true });
        } else {
          setState({ updateAvailable: true });
        }
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (pendingApply) {
        pendingApply = false;
        window.location.reload();
        return;
      }
      if (hadController) {
        setState({ offlineReady: true, updateAvailable: true });
      } else {
        setState({ offlineReady: true });
      }
    });

    await navigator.serviceWorker.ready;
    setState({ offlineReady: true, registered: true });

    // Best-effort: ask the browser not to evict local IndexedDB data under storage pressure.
    void requestPersistentStorage();
  } catch {
    setState({ registrationError: 'SERVICE_WORKER_REGISTRATION_FAILED' });
  }
}

export type PwaUpdateCheckResult = 'UPDATE_FOUND' | 'UP_TO_DATE' | 'UNAVAILABLE';

export async function checkForPwaUpdate(): Promise<PwaUpdateCheckResult> {
  const registration = registrationRef;
  if (registration === null) return 'UNAVAILABLE';
  try {
    await registration.update();
    if (registration.waiting !== null || registration.installing !== null) {
      setState({ updateAvailable: true });
      return 'UPDATE_FOUND';
    }
    return 'UP_TO_DATE';
  } catch {
    return 'UNAVAILABLE';
  }
}

export function applyPwaUpdate(): void {
  const waiting = registrationRef?.waiting ?? null;
  if (waiting === null) {
    window.location.reload();
    return;
  }

  pendingApply = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
  window.setTimeout(() => {
    if (pendingApply) {
      pendingApply = false;
      window.location.reload();
    }
  }, 1500);
}
