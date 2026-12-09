/**
 * Keeps the address bar a share link for the editor text. A share rewrites
 * the address to `#spec=<payload>` on /playground/, drops `?src=` (the text
 * now differs from the source) and keeps every other query param, with
 * `theme=site` following the theme button. Text too large for a link leaves a
 * bare address and a note saying so. The page only shares after the reader
 * edits or picks a template, so an untouched `?src=` link keeps its query.
 * The browser's history, clipboard and the encoder are passed in.
 */
import { MAX_FRAGMENT_CHARS, type ShareState, shareState } from "./share-url";

const PAGE_PATH = "/playground/";

/** Whose theme the stage draws with: the spec's own, or the site's. */
export type StageTheme = "spec" | "site";

/** What a share reads and writes outside itself. */
export type ShareAddressDeps = {
  currentAddress: () => string;
  /** Whose theme the stage draws with now; read when a share finishes, so a toggle during encoding holds. */
  currentTheme: () => StageTheme;
  replaceAddress: (href: string) => void;
  encodeSpecPayload: (text: string) => Promise<string>;
  /** Shows a note under the toolbar; an empty string clears it. */
  showNote: (note: string) => void;
  writeClipboard: (text: string) => Promise<void>;
  /** Called after Copy link put the link on the clipboard. */
  onCopied: () => void;
};

/** Rewrites the address for the editor text, and copies it. */
export interface ShareAddress {
  /** Rewrites the address to the text's link; a share that finishes after a newer one is dropped. */
  share(text: string): Promise<void>;
  /** Shares the text, then copies the link when there is one. */
  copyLink(text: string): Promise<void>;
  /**
   * Puts the current theme in the address at once, touching only the `theme`
   * param, so an untouched `?src=` link still reloads its source.
   */
  showTheme(): void;
}

/** The address with `theme=site` when the stage uses the site's theme, and no `theme` otherwise. */
export function withTheme(address: string, theme: StageTheme): string {
  const url = new URL(address);
  if (theme === "site") url.searchParams.set("theme", "site");
  else url.searchParams.delete("theme");
  return url.href;
}

/** The page's address for a share state: with the link, or bare when there is none. `?src=` is dropped. */
export function shareAddress(
  address: string,
  state: ShareState | undefined,
  theme: StageTheme,
): string {
  const url = new URL(withTheme(address, theme));
  url.pathname = PAGE_PATH;
  url.searchParams.delete("src");
  url.hash = state?.kind === "link" ? state.hash : "";
  return url.href;
}

/** The note for a share state: why there is no link when the text is too large, else nothing. */
export function shareNote(state: ShareState | undefined): string {
  if (state?.kind !== "too-large") return "";
  return `Too large to share as a link: the encoded spec is ${state.length.toLocaleString()} characters and a link holds ${MAX_FRAGMENT_CHARS.toLocaleString()}. Download the JSON to share it.`;
}

/** Starts the share steps for one page. */
export function createShareAddress(deps: ShareAddressDeps): ShareAddress {
  let latestRun = 0;

  async function share(text: string): Promise<void> {
    const run = ++latestRun;
    try {
      const payload = text.trim() === "" ? undefined : await deps.encodeSpecPayload(text);
      if (run !== latestRun) return;
      const state = payload === undefined ? undefined : shareState(payload);
      deps.replaceAddress(shareAddress(deps.currentAddress(), state, deps.currentTheme()));
      deps.showNote(shareNote(state));
    } catch (error) {
      console.error("Building the playground share link failed", error);
      deps.showNote("Could not build a share link. Download the JSON instead.");
    }
  }

  async function copyLink(text: string): Promise<void> {
    await share(text);
    const address = deps.currentAddress();
    if (!new URL(address).hash.startsWith("#spec=")) return;
    try {
      await deps.writeClipboard(address);
      deps.showNote("Link copied.");
      deps.onCopied();
    } catch (error) {
      console.warn("Copying the playground link failed", error);
      deps.showNote("Copy failed. Copy the address bar instead.");
    }
  }

  function showTheme(): void {
    deps.replaceAddress(withTheme(deps.currentAddress(), deps.currentTheme()));
  }

  return { share, copyLink, showTheme };
}
