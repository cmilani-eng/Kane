/**
 * Shared localStorage JSON helpers for game progress stores.
 * Games supply their own key, empty value, and cleaner; this owns device access and I/O.
 *
 * Used by: skateStore, chessStore, ragdollStore, scoreboard (deviceStorage only).
 */

/** Enough for load/save. Tests often stub only these two. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage-shaped store that can also delete keys. */
export type RemovableStorage = StorageLike & Pick<Storage, 'removeItem'>;

/** Browser localStorage, or null when unavailable / blocked. */
export function deviceStorage(): RemovableStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Read JSON under `key`, run it through `clean`, or return `empty` when missing / bad.
 */
export function loadJson<T>(
  key: string,
  empty: () => T,
  clean: (raw: unknown) => T,
  storage: StorageLike | null = deviceStorage(),
): T {
  if (!storage) return empty();
  try {
    const text = storage.getItem(key);
    return text ? clean(JSON.parse(text)) : empty();
  } catch {
    return empty();
  }
}

/** Write JSON under `key`. Quietly ignores quota / private-mode failures. */
export function saveJson(key: string, value: unknown, storage: StorageLike | null = deviceStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota / private mode: progress just will not persist
  }
}

/** Remove a key. Quietly ignores failures. */
export function removeJson(key: string, storage: RemovableStorage | null = deviceStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignore
  }
}
