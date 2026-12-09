import { afterEach, describe, expect, it, vi } from "vitest";
import { createShareAddress, type ShareAddressDeps } from "./share-address";
import { MAX_FRAGMENT_CHARS } from "./share-url";

const SRC_LINK =
  "https://openchart.steamfield.io/playground/?src=https%3A%2F%2Fdata.example%2Fa.json&theme=site&renderer=canvas";

/** A page whose address, history and clipboard are plain values the test reads back. */
function setup(start = SRC_LINK, overrides: Partial<ShareAddressDeps> = {}) {
  const page = { address: start, note: "", clipboard: "", copied: 0 };
  const sharer = createShareAddress({
    currentAddress: () => page.address,
    replaceAddress: (href) => {
      page.address = href;
    },
    encodeSpecPayload: async (text) => `enc(${text})`,
    showNote: (note) => {
      page.note = note;
    },
    writeClipboard: async (text) => {
      page.clipboard = text;
    },
    onCopied: () => {
      page.copied += 1;
    },
    ...overrides,
  });
  return { page, sharer };
}

afterEach(() => vi.restoreAllMocks());

describe("share", () => {
  it("drops ?src= and keeps renderer and the site theme on the first edit", async () => {
    const { page, sharer } = setup();

    await sharer.share('{"mark":"line"}', "site");

    const url = new URL(page.address);
    expect(url.pathname).toBe("/playground/");
    expect([...url.searchParams]).toEqual([
      ["theme", "site"],
      ["renderer", "canvas"],
    ]);
    expect(url.hash).toBe('#spec=enc({"mark":"line"})'.replaceAll('"', "%22"));
    expect(page.note).toBe("");
  });

  it("removes theme when the stage uses the spec's own theme", async () => {
    const { page, sharer } = setup();

    await sharer.share("{}", "spec");

    expect(new URL(page.address).searchParams.has("theme")).toBe(false);
  });

  it("leaves a bare address for empty text", async () => {
    const { page, sharer } = setup(
      "https://openchart.steamfield.io/playground/?renderer=svg#spec=old",
    );

    await sharer.share("  \n", "spec");

    expect(page.address).toBe("https://openchart.steamfield.io/playground/?renderer=svg");
  });

  it("says why there is no link when the encoded text is too large", async () => {
    const { page, sharer } = setup(SRC_LINK, {
      encodeSpecPayload: async () => "x".repeat(MAX_FRAGMENT_CHARS + 1),
    });

    await sharer.share("{}", "spec");

    expect(new URL(page.address).hash).toBe("");
    expect(page.note).toBe(
      "Too large to share as a link: the encoded spec is 16,001 characters and a link holds 16,000. Download the JSON to share it.",
    );
  });

  it("drops a share that finishes after a newer one", async () => {
    let finishFirst: (payload: string) => void = () => {};
    const { page, sharer } = setup(SRC_LINK, {
      encodeSpecPayload: (text) =>
        text === "first"
          ? new Promise((resolve) => {
              finishFirst = resolve;
            })
          : Promise.resolve(text),
    });

    const first = sharer.share("first", "spec");
    await sharer.share("second", "spec");
    finishFirst("first");
    await first;

    expect(new URL(page.address).hash).toBe("#spec=second");
  });

  it("notes the failure and keeps the address when encoding throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { page, sharer } = setup(SRC_LINK, {
      encodeSpecPayload: () => Promise.reject(new Error("deflate unavailable")),
    });

    await sharer.share("{}", "spec");

    expect(page.address).toBe(SRC_LINK);
    expect(page.note).toBe("Could not build a share link. Download the JSON instead.");
  });
});

describe("copyLink", () => {
  it("copies the share link and reports the copy", async () => {
    const { page, sharer } = setup();

    await sharer.copyLink("abc", "spec");

    expect(page.clipboard).toBe(page.address);
    expect(new URL(page.clipboard).hash).toBe("#spec=enc(abc)");
    expect(page.note).toBe("Link copied.");
    expect(page.copied).toBe(1);
  });

  it("copies nothing when there is no link", async () => {
    const { page, sharer } = setup();

    await sharer.copyLink("", "spec");

    expect(page.clipboard).toBe("");
    expect(page.copied).toBe(0);
  });

  it("says to copy the address bar when the clipboard refuses", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { page, sharer } = setup(SRC_LINK, {
      writeClipboard: () => Promise.reject(new DOMException("Denied", "NotAllowedError")),
    });

    await sharer.copyLink("abc", "spec");

    expect(page.note).toBe("Copy failed. Copy the address bar instead.");
    expect(page.copied).toBe(0);
  });
});
