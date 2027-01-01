/**
 * Map-backed `Storage` fake for tests that run without a browser `localStorage`.
 */

/** A fresh, empty in-memory `Storage`. */
export function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

/** Replace `globalThis.localStorage` with a fresh `memoryStorage()`. Call it in `beforeEach`. */
export function installMemoryStorage(): Storage {
  const storage = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  });
  return storage;
}
