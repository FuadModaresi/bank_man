import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  applyPwaUpdate,
  checkForPwaUpdate,
  getPwaOfflineState,
  subscribePwaOffline,
} from '../pwa/pwaClient';
import {
  getStoragePersistenceState,
  requestPersistentStorage,
  type StoragePersistenceState,
} from '../pwa/storagePersistence';

const INITIAL_STORAGE_STATE: StoragePersistenceState = {
  supported: false,
  persisted: false,
  estimate: null,
};

export function usePwaOffline() {
  const sw = useSyncExternalStore(
    subscribePwaOffline,
    getPwaOfflineState,
    getPwaOfflineState,
  );
  const [storage, setStorage] = useState<StoragePersistenceState>(INITIAL_STORAGE_STATE);
  const [storageBusy, setStorageBusy] = useState(false);

  const refreshStorage = useCallback(async () => {
    setStorage(await getStoragePersistenceState());
  }, []);

  useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  const persistStorage = useCallback(async (): Promise<boolean> => {
    setStorageBusy(true);
    try {
      const persisted = await requestPersistentStorage();
      await refreshStorage();
      return persisted;
    } finally {
      setStorageBusy(false);
    }
  }, [refreshStorage]);

  const checkForUpdate = useCallback(async () => checkForPwaUpdate(), []);

  return {
    sw,
    storage,
    storageBusy,
    refreshStorage,
    persistStorage,
    checkForUpdate,
    applyUpdate: applyPwaUpdate,
  };
}
