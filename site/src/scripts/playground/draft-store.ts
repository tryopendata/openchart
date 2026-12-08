/**
 * Keeps the reader's draft in localStorage, with one slot for the draft a
 * shared link replaced. Blocked or full storage turns persistence off quietly.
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

/** Creates the store over `storage()`, which may throw when storage is blocked. */
export function createDraftStore(
  _storage: () => Storage,
  _logError: (error: unknown) => void,
): DraftStore {
  throw new Error("not implemented");
}
