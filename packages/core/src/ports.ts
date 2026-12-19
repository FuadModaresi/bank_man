import type { EntityId, IsoTimestamp } from '@bank-manager/types';

export interface Clock {
  nowIso(): IsoTimestamp;
}

export interface IdGenerator {
  nextId(): EntityId;
}

export const systemClock: Clock = {
  nowIso: () => new Date().toISOString(),
};

export const cryptoIdGenerator: IdGenerator = {
  nextId: () => {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    throw new Error('Secure UUID generator (crypto.randomUUID) is unavailable in this runtime.');
  },
};
