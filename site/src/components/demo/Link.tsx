/** The playground action shared by demo toolbars, the docs home and standalone code examples. */
import { renderToStaticMarkup } from "react-dom/server";
import { DEMO_ATTR } from "../../lib/demo/markup";

/** Keep the example open for reference while the reader edits its spec in a new tab. */
export function Link({ href }: { href: string }) {
  return (
    <a
      className="demo-playground-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="Open in playground (opens in a new tab)"
      {...{ [DEMO_ATTR.playgroundLink]: "" }}
      data-pagefind-ignore=""
    >
      Open in playground
    </a>
  );
}

/** Both Markdown processors and the demo toolbar build their markup outside Astro. */
export function playgroundLinkHtml(href: string) {
  return renderToStaticMarkup(<Link href={href} />);
}
