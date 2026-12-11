/** Exercises GitHub-intent tracking through delegated DOM events. */

import { expect, it } from "vitest";
import { reportIssueUrl } from "../scripts/playground/share-url";
import { githubIntent, type OutboundProps, watchOutboundClicks } from "./outbound";

const REPO_URL = "https://github.com/tryopendata/openchart";
const source = {
  destination: "github",
  target_repo: "tryopendata/openchart",
  product: "openchart",
  surface: "page",
  link_kind: "source",
} satisfies OutboundProps;

function setup(markup: string) {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = markup;
  const sent: OutboundProps[] = [];
  watchOutboundClicks(doc, (props) => sent.push(props));
  return { doc, sent };
}

function activate(doc: Document, selector = "a", type = "click", button = 0) {
  const target = doc.querySelector(selector);
  if (!target) throw new Error(`Missing test link ${selector}`);
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button });
  target.dispatchEvent(event);
  return event;
}

it("reports a header star link clicked through its nested icon", () => {
  const { doc, sent } = setup(
    `<header><a data-part="github-star" href="${REPO_URL}"><svg><path /></svg></a></header>`,
  );
  activate(doc, "path");
  expect(sent).toEqual([{ ...source, surface: "header", link_kind: "star" }]);
});

it("reports the canonical repo for a footer releases link", () => {
  const { doc, sent } = setup(
    '<footer><a href="https://www.github.com/TryOpenData/OpenChart.git/releases?ref=footer#latest">Releases</a></footer>',
  );
  activate(doc);
  expect(sent).toEqual([{ ...source, surface: "footer" }]);
});

it("uses the closest explicit surface and recognizes a star marker on an ancestor", () => {
  const { doc, sent } = setup(`
    <header data-track-surface="product_block">
      <div data-track-surface="hero" data-part="github-star">
        <a href="${REPO_URL}">Star</a>
      </div>
    </header>`);
  activate(doc);
  expect(sent).toEqual([{ ...source, surface: "hero", link_kind: "star" }]);
});

it("reports the playground's issue link without its prefilled details", () => {
  const href = reportIssueUrl({
    repo: "tryopendata/openchart",
    version: "1.0.0",
    message: "Render failed",
    payload: "encoded-spec",
    origin: "https://openchart.test",
  });
  const { doc, sent } = setup('<div data-track-surface="playground"><a>Report this</a></div>');
  doc.querySelector("a")?.setAttribute("href", href);
  activate(doc);
  expect(sent).toEqual([{ ...source, surface: "playground" }]);
});

it.each([
  ["/docs/charts/", "docs"],
  ["/blog/post/", "blog"],
  ["/examples/", "page"],
])("falls back to the route at %s when the nearest surface is invalid", (path, surface) => {
  const previous = location.href;
  const anchor = document.createElement("a");
  anchor.href = `${REPO_URL}/releases/tag/v1`;
  anchor.dataset.trackSurface = "unrecognized";
  const container = document.createElement("div");
  container.dataset.trackSurface = "hero";
  container.append(anchor);
  try {
    history.replaceState(null, "", path);
    expect(githubIntent(anchor)).toEqual({ ...source, surface });
  } finally {
    history.replaceState(null, "", previous);
  }
});

it("reports a middle click and ignores a right click", () => {
  const { doc, sent } = setup(`<a href="${REPO_URL}/blob/main/README.md">Readme</a>`);
  activate(doc, "a", "auxclick", 2);
  expect(sent).toEqual([]);
  activate(doc, "a", "auxclick", 1);
  expect(sent).toEqual([source]);
});

it.each([
  ["a repo outside the allowlist", "https://github.com/tryopendata/other"],
  ["a GitHub profile", "https://github.com/tryopendata"],
  ["a lookalike host", "https://github.com.example.com/tryopendata/openchart"],
  ["a tagged release asset", `${REPO_URL}/releases/download/v1/chart.zip`],
  ["the latest release asset", `${REPO_URL}/releases/latest/download/chart.zip`],
  ["an invalid URL", "https://["],
])("ignores %s", (_name, href) => {
  const { doc, sent } = setup(`<a href="${href}">Link</a>`);
  activate(doc);
  expect(sent).toEqual([]);
});

it("keeps the first handler on repeat registration and sees replacement links", () => {
  const { doc, sent } = setup(`<a href="${REPO_URL}">Original link</a>`);
  const second: OutboundProps[] = [];
  watchOutboundClicks(doc, (props) => second.push(props));
  doc.body.innerHTML = `<a href="${REPO_URL}">Replacement link</a>`;
  activate(doc);
  expect(sent).toEqual([source]);
  expect(second).toEqual([]);
});

it("observes a click before bubbling is stopped and leaves the default action alone", () => {
  const { doc, sent } = setup(`<a href="${REPO_URL}">Source</a>`);
  doc.querySelector("a")?.addEventListener("click", (event) => event.stopPropagation());
  const event = activate(doc);
  expect(sent).toEqual([source]);
  expect(event.defaultPrevented).toBe(false);
});
