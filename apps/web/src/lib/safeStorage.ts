// apps/web/src/lib/safeStorage.ts
export type KV = { getItem(key: string): Promise<string | null>; setItem(key: string, v: string): Promise<void>; removeItem(key: string): Promise<void> };

function createNoop(): KV {
  return {
    async getItem() { return null },
    async setItem() {},
    async removeItem() {},
  };
}

export const safeStorage: KV = (typeof window !== 'undefined' && typeof indexedDB !== 'undefined')
  ? {
      // use localStorage in browser; simple + avoids idb on SSR
      async getItem(k) { return window.localStorage.getItem(k) },
      async setItem(k, v) { window.localStorage.setItem(k, v) },
      async removeItem(k) { window.localStorage.removeItem(k) },
    }
  : createNoop();

