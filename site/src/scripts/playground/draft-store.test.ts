/**
 * Behavior tests for the draft store over an in-memory `Storage`, including
 * blocked and full storage.
 */
import { describe, expect, it, vi } from "vitest";
import { createDraftStore, DRAFT_KEY, PREVIOUS_KEY } from "./draft-store";

/** An in-memory Storage that can be made full, as a whole or for one key. */
class MemoryStorage implements Storage {
  full = false;
  fullKey: string | undefined;
  private items = new Map<string, string>();
  get length(): number {
    return this.items.size;
  }
  clear(): void {
    this.items.clear();
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  setItem(key: string, value: string): void {
    if (this.full || key === this.fullKey) throw new DOMException("full", "QuotaExceededError");
    this.items.set(key, value);
  }
}

function openStore() {
  const storage = new MemoryStorage();
  const logError = vi.fn();
  const store = createDraftStore(() => storage, logError);
  return { storage, logError, store };
}

describe("draft store", () => {
  it("reads nothing before anything was written", () => {
    const { store } = openStore();

    expect(store.read()).toBeUndefined();
    expect(store.readPrevious()).toBeUndefined();
  });

  it("reads back what was written, under the saved key", () => {
    const { storage, store } = openStore();

    store.write('{"a":1}');

    expect(store.read()).toBe('{"a":1}');
    expect(storage.getItem(DRAFT_KEY)).toBe('{"a":1}');
  });

  it("keeps an emptied editor as an empty draft", () => {
    const { store } = openStore();

    store.write("x");
    store.write("");

    expect(store.read()).toBe("");
  });

  describe("blocked storage", () => {
    const blocked = () => {
      throw new DOMException("denied", "SecurityError");
    };

    it("reads nothing and writes nothing without throwing", () => {
      const store = createDraftStore(blocked, vi.fn());

      expect(store.read()).toBeUndefined();
      expect(() => store.write("x")).not.toThrow();
      expect(store.read()).toBeUndefined();
      expect(store.readPrevious()).toBeUndefined();
      expect(() => store.clearPrevious()).not.toThrow();
    });

    it("reports that adopting a shared spec moved no draft", () => {
      const store = createDraftStore(blocked, vi.fn());

      expect(store.adoptShared("shared")).toBe(false);
    });
  });

  describe("full storage", () => {
    it("logs the quota error once across repeated writes and keeps the last saved draft", () => {
      const { storage, logError, store } = openStore();
      store.write("saved");
      storage.full = true;

      expect(() => {
        store.write("one");
        store.write("two");
        store.write("three");
      }).not.toThrow();

      expect(logError).toHaveBeenCalledTimes(1);
      expect(logError.mock.calls[0]?.[0]).toMatchObject({ name: "QuotaExceededError" });
      expect(store.read()).toBe("saved");
    });
  });

  describe("adoptShared", () => {
    it("saves the shared spec as the draft with nothing to move when there was no draft", () => {
      const { store } = openStore();

      expect(store.adoptShared("shared")).toBe(false);

      expect(store.read()).toBe("shared");
      expect(store.readPrevious()).toBeUndefined();
    });

    it("moves a different draft to the previous slot", () => {
      const { storage, store } = openStore();
      store.write("mine");

      expect(store.adoptShared("shared")).toBe(true);

      expect(store.read()).toBe("shared");
      expect(store.readPrevious()).toBe("mine");
      expect(storage.getItem(PREVIOUS_KEY)).toBe("mine");
    });

    it("leaves the previous slot alone when the shared text equals the draft", () => {
      const { store } = openStore();
      store.write("mine");
      store.adoptShared("shared");

      expect(store.adoptShared("shared")).toBe(false);

      expect(store.read()).toBe("shared");
      expect(store.readPrevious()).toBe("mine");
    });

    it("does not create a previous slot when the shared text equals the draft", () => {
      const { store } = openStore();
      store.write("same");

      expect(store.adoptShared("same")).toBe(false);

      expect(store.readPrevious()).toBeUndefined();
    });

    it("keeps the previous slot through later writes until it is cleared", () => {
      const { store } = openStore();
      store.write("mine");
      store.adoptShared("shared");

      store.write("edit 1");
      store.write("edit 2");
      expect(store.readPrevious()).toBe("mine");

      store.clearPrevious();
      expect(store.readPrevious()).toBeUndefined();
      expect(store.read()).toBe("edit 2");
    });

    it("keeps the reader's draft when it cannot be moved aside for a shared spec", () => {
      const { storage, logError, store } = openStore();
      store.write("mine");
      storage.fullKey = PREVIOUS_KEY;

      expect(store.adoptShared("shared")).toBe(false);

      expect(store.read()).toBe("mine");
      expect(store.readPrevious()).toBeUndefined();
      expect(logError.mock.calls).toEqual([
        [expect.objectContaining({ name: "QuotaExceededError" })],
      ]);
    });

    it("replaces the previous slot when a second shared spec arrives over a different draft", () => {
      const { store } = openStore();
      store.write("first draft");
      store.adoptShared("shared 1");
      store.write("second draft");

      expect(store.adoptShared("shared 2")).toBe(true);

      expect(store.read()).toBe("shared 2");
      expect(store.readPrevious()).toBe("second draft");
    });
  });
});
