/** Classifies GitHub repo links and delegates their analytics to the client entry. */

const REPO = "tryopendata/openchart";
const SURFACES = [
  "header",
  "hero",
  "footer",
  "docs",
  "blog",
  "product_block",
  "playground",
  "page",
] as const;
type Surface = (typeof SURFACES)[number];

export type OutboundProps = {
  destination: "github";
  target_repo: typeof REPO;
  product: "openchart";
  surface: Surface;
  link_kind: "star" | "source";
};

function surfaceOf(anchor: HTMLAnchorElement): Surface {
  const value = anchor.closest("[data-track-surface]")?.getAttribute("data-track-surface");
  const surface = SURFACES.find((allowed) => allowed === value);
  if (surface) return surface;
  if (anchor.closest("header")) return "header";
  if (anchor.closest("footer")) return "footer";
  const pathname = anchor.ownerDocument.location?.pathname;
  if (pathname?.startsWith("/docs")) return "docs";
  if (pathname?.startsWith("/blog")) return "blog";
  return "page";
}

/** Returns the controlled properties for a tracked repo link, or null. */
export function githubIntent(anchor: HTMLAnchorElement): OutboundProps | null {
  let url: URL;
  try {
    url = new URL(anchor.href);
  } catch {
    return null;
  }
  if (url.host !== "github.com" && url.host !== "www.github.com") return null;

  const [, owner, repo, area, action, subAction] = url.pathname.split("/");
  if (!owner || !repo) return null;
  const targetRepo = `${owner.toLowerCase()}/${repo.toLowerCase().replace(/\.git$/, "")}`;
  if (targetRepo !== REPO) return null;
  if (
    area === "releases" &&
    (action === "download" || (action === "latest" && subAction === "download"))
  ) {
    return null;
  }

  return {
    destination: "github",
    target_repo: targetRepo,
    product: "openchart",
    surface: surfaceOf(anchor),
    link_kind: anchor.closest('[data-part="github-star"]') ? "star" : "source",
  };
}

const watched = new WeakSet<Document>();

/** Observes link activations once per document, even when content is replaced. */
export function watchOutboundClicks(doc: Document, send: (props: OutboundProps) => void): void {
  if (watched.has(doc)) return;
  watched.add(doc);

  function onClick(event: MouseEvent) {
    if (event.type === "auxclick" && event.button !== 1) return;
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest("a[href]");
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const props = githubIntent(anchor);
    if (props) send(props);
  }

  const options = { capture: true, passive: true };
  doc.addEventListener("click", onClick, options);
  doc.addEventListener("auxclick", onClick, options);
}
