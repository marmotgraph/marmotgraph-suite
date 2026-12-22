/** The mode the user last chose for an instance - kept in the browser so the next instance opened is shown in it, too */
const PREFERRED_MODE_STORAGE_KEY = "marmotgraph.preferredInstanceMode";

/** The mode the user last chose (one of the given ones) - undefined if the user never chose one. */
export function preferredInstanceMode<T extends string>(modes: readonly T[]): T | undefined {
  try {
    const stored = localStorage.getItem(PREFERRED_MODE_STORAGE_KEY);
    return modes.find((mode) => mode === stored);
  } catch {
    return undefined;
  }
}

/** Remembers the mode the user chose - only an explicit choice, not a fallback (e.g. on a read-only instance). */
export function rememberPreferredInstanceMode(mode: string) {
  try {
    localStorage.setItem(PREFERRED_MODE_STORAGE_KEY, mode);
  } catch {
    // Without storage, every instance opened from elsewhere is shown in the read mode
  }
}
