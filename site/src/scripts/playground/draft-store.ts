/**
 * Keeps the reader's draft in localStorage, with one slot for the draft a
 * shared link replaced. Blocked or full storage turns persistence off quietly.
 * The two keys are a saved format: changing them loses every reader's draft.
 */

export const DRAFT_KEY = "openchart:playground:draft";
export const PREVIOUS_KEY = "openchart:playground:previous";

/** The draft and the previous-draft slot. */
export interface DraftStore {
  read(): string | undefined;
  write(text: string): void;
  /** Saves a shared spec as the draft; returns true when a different draft moved to the previous slot. */
  adoptShared(text: string): boolean;
  readPrevious(): string | undefined;
  clearPrevious(): void;
}

/**
 * Creates the store over `storage()`, which may throw when storage is blocked.
 * A throw from `storage()` makes that one call a no-op. A full storage drops the
 * write and logs the first quota error through `logError`; other write errors propagate.
 * When the old draft cannot be moved to the previous slot, `adoptShared` leaves
 * it as the draft and returns false rather than lose it.
 */
export function createDraftStore(
  storage: () => Storage,
  logError: (error: unknown) => void,
): DraftStore {
  let quotaReported = false;

  function openStorage(): Storage | undefined {
    try {
      return storage();
    } catch {
      // Blocked storage (private mode, a sandboxed frame, a site setting) is a
      // normal reader choice, so the playground simply runs without persistence.
      return undefined;
    }
  }

  function readItem(key: string): string | undefined {
    return openStorage()?.getItem(key) ?? undefined;
  }

  /** Writes one item; returns whether it was saved. */
  function writeItem(key: string, value: string): boolean {
    const target = openStorage();
    if (!target) return false;
    try {
      target.setItem(key, value);
      return true;
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      if (!quotaReported) logError(error);
      quotaReported = true;
      return false;
    }
  }

  return {
    read: () => readItem(DRAFT_KEY),
    write: (text) => {
      writeItem(DRAFT_KEY, text);
    },
    adoptShared(text) {
      const draft = readItem(DRAFT_KEY);
      const displaces = draft !== undefined && draft !== text;
      // Keep the reader's draft in place when it cannot be moved aside first.
      if (displaces && !writeItem(PREVIOUS_KEY, draft)) return false;
      writeItem(DRAFT_KEY, text);
      return displaces;
    },
    readPrevious: () => readItem(PREVIOUS_KEY),
    clearPrevious: () => {
      openStorage()?.removeItem(PREVIOUS_KEY);
    },
  };
}

/** Browsers name a full storage differently; Firefox used its own name and code 1014. */
function isQuotaError(error: unknown): boolean {
  if (!(error instanceof DOMException)) return false;
  return (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 ||
    error.code === 1014
  );
}
