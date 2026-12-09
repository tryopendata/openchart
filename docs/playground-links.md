---
title: "Playground links"
description: "Open a spec in the playground from a link: the #spec, #json and ?src forms, their limits, and encoding recipes for JavaScript, Node and Python."
section: agents
order: 3
---

# Playground links

The [playground](https://openchart.steamfield.io/playground/) opens with a spec already in the editor when the link carries one. A link can hold the spec itself or point at a file that does. Use it to hand a reader a chart they can edit, to attach a reproduction to a bug report, or to let an agent show the spec it just wrote.

## Choose a form

| Form | Looks like | Use it for |
|------|-----------|------------|
| `#spec=` | `/playground/#spec=<base64url>` | Tools. The spec is compressed, so the link stays short, and the playground writes this form itself when you edit or press Copy link. |
| `#json=` | `/playground/#json=<percent-encoded JSON>` | Links written by hand or by a language model. No compression step, so a small spec takes one line of code. |
| `?src=` | `/playground/?src=<https URL>` | Large specs, and specs that change. The playground fetches the file when the page opens. |

When a link carries more than one form, the playground reads `#spec=` first, then `#json=`, then `?src=`. A link with none of them opens the reader's saved draft, or the sample spec when there is no draft.

## Link to a spec

A `#json=` link looks like this. The JSON is the spec with each reserved character percent-encoded, which `encodeURIComponent` produces:

```text
https://openchart.steamfield.io/playground/#json=%7B%22mark%22%3A%22bar%22%2C%22data%22%3A%5B%7B%22team%22%3A%22Red%22%2C%22score%22%3A3%7D%2C%7B%22team%22%3A%22Blue%22%2C%22score%22%3A5%7D%5D%2C%22encoding%22%3A%7B%22x%22%3A%7B%22field%22%3A%22team%22%2C%22type%22%3A%22nominal%22%7D%2C%22y%22%3A%7B%22field%22%3A%22score%22%2C%22type%22%3A%22quantitative%22%7D%7D%7D
```

[Open this example in the playground](https://openchart.steamfield.io/playground/#json=%7B%22mark%22%3A%22bar%22%2C%22data%22%3A%5B%7B%22team%22%3A%22Red%22%2C%22score%22%3A3%7D%2C%7B%22team%22%3A%22Blue%22%2C%22score%22%3A5%7D%5D%2C%22encoding%22%3A%7B%22x%22%3A%7B%22field%22%3A%22team%22%2C%22type%22%3A%22nominal%22%7D%2C%22y%22%3A%7B%22field%22%3A%22score%22%2C%22type%22%3A%22quantitative%22%7D%7D%7D)

A `#json=` link tolerates what browsers and chat apps do to URLs. If some characters are percent-encoded and others are not, the playground decodes the ones that are. A `%` that starts no valid escape, such as the one in "100%", stays as written.

A `#spec=` payload is the spec's JSON as UTF-8, compressed with raw deflate (no zlib or gzip header), then written as base64url. The playground also accepts standard base64 with `+` and `/`, and with or without `=` padding. A `#spec=` link for a bar chart of coffee sales:

```text
https://openchart.steamfield.io/playground/#spec=VY49DsIwDEavEnnOUBAgyFpxCmBwGxci0qTkB6iq3J0EpAKLJfu9z_YEPborCGjQAQeJAUEcJpBOmTLe-8GR9zazNg4exGJZJf7lNXbHWFW0YxiZRhVmcbv-86yWrHH0mPlmlU4cyLRWKnMGMcGzlE6RljnwljiEcaDc3SKaoAIGdSdIHMZf9XNjdo3tlUENKXvtxdmeipzTutA672W-fBOsxDFbLw==
```

[Open this example in the playground](https://openchart.steamfield.io/playground/#spec=VY49DsIwDEavEnnOUBAgyFpxCmBwGxci0qTkB6iq3J0EpAKLJfu9z_YEPborCGjQAQeJAUEcJpBOmTLe-8GR9zazNg4exGJZJf7lNXbHWFW0YxiZRhVmcbv-86yWrHH0mPlmlU4cyLRWKnMGMcGzlE6RljnwljiEcaDc3SKaoAIGdSdIHMZf9XNjdo3tlUENKXvtxdmeipzTutA672W-fBOsxDFbLw==)

For `?src=`, the value is an `https:` URL, or a path on the playground's own site that starts with `/`. Percent-encode the URL when it has a query string of its own. Other forms are refused: `http:`, `data:`, `javascript:`, and relative paths such as `spec.json`. A path starting with `/` is accepted only when it resolves to the playground's own origin, so `//example.com/spec.json` and `/\example.com/spec.json` are refused.

```text
https://openchart.steamfield.io/playground/?src=https%3A%2F%2Fraw.githubusercontent.com%2Fyou%2Frepo%2Fmain%2Fspec.json
```

The playground shows "Loaded from raw.githubusercontent.com" above the editor so the reader knows where the text came from. The address bar keeps the `?src=` link until the reader edits or picks a template; after that it becomes a `#spec=` link for the edited text.

## Size limits

| Limit | Value | What happens past it |
|-------|-------|----------------------|
| `#spec=` payload the playground writes | 16,000 characters | It shows "Too large to share as a link" and leaves the address bar without a fragment. |
| `#spec=` payload once inflated | 5 MB | The link is refused with a decode problem. The playground stops inflating at the limit, so a small link cannot expand without bound. |
| `?src=` response | 5 MB | The fetch is cancelled and the playground shows a problem naming the host. |
| `?src=` wait | 10 seconds | The fetch is cancelled and the playground shows a problem naming the host. |

The 16,000-character figure is guidance for the links you build, not a limit the playground enforces on links it reads. Chat apps, issue trackers and email clients cut or rewrap long URLs, and a cut `#spec=` link no longer decodes. Keep your links under 16,000 characters of payload, and switch to `?src=` when the compressed spec is larger. A prefilled GitHub issue link is tighter still: GitHub truncates long prefill URLs, so the playground's "Report this" link carries the spec only when the payload is under 6,000 characters.

## Host a spec for `?src=`

The playground fetches `?src=` files from the reader's browser, so the server must send `Access-Control-Allow-Origin` for the playground's origin. `raw.githubusercontent.com` does, which makes a file in a public GitHub repository the easiest host. A server that omits the header makes the fetch fail, and the playground says so in its problems list.

The request carries no cookies or credentials, so a file behind a login does not load. The response's content type is ignored; the body must be the spec as JSON text.

## Match a page's look

Two query parameters set how the playground renders. They work with every form and the playground keeps them when it rewrites the address.

| Parameter | Values | Effect |
|-----------|--------|--------|
| `theme` | `site` | Render with the site's theme instead of the spec's own. The playground's theme control starts on Site. |
| `renderer` | `canvas`, `svg` | Draw point marks on canvas or as SVG. Without it the library chooses. |

```text
https://openchart.steamfield.io/playground/?theme=site&renderer=canvas#spec=...
```

The "Open in playground" link on each demo figure uses `?src=` with `theme=site` for figures that follow the page theme.

## Privacy

Browsers never send the fragment to a server, so the spec in a `#spec=` or `#json=` link stays between the reader's browser and the page. The site's hosting never sees it. A `?src=` link is different: the reader's browser requests that URL from its host, which sees the request.

The playground keeps the reader's draft in their browser's local storage. Usage analytics record the kind of link opened, the spec kind and the code of a problem. They go out for every visitor, without cookies until the reader accepts them, and carry no spec text, data or `src` URL. Clicks in the editor, chart and problems list are not recorded, and session recordings, which start only after the reader accepts, show those areas as blank boxes.

## Recipes

Each recipe turns a spec into a `#spec=` link. They are tested against the playground's decoder.

### Browser

```js title="browser.js"
async function playgroundLink(spec) {
  const bytes = new TextEncoder().encode(JSON.stringify(spec));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const packed = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (const byte of packed) binary += String.fromCharCode(byte);
  const payload = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `https://openchart.steamfield.io/playground/#spec=${payload}`;
}
```

### Node

```js title="node.mjs"
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const packed = deflateRawSync(Buffer.from(JSON.stringify(spec), "utf8"));
console.log(`https://openchart.steamfield.io/playground/#spec=${packed.toString("base64url")}`);
```

### Python

```python title="link.py"
import base64, json, sys, zlib

text = json.dumps(json.load(open(sys.argv[1])), separators=(",", ":"))
packer = zlib.compressobj(wbits=-15)
packed = packer.compress(text.encode("utf-8")) + packer.flush()
print("https://openchart.steamfield.io/playground/#spec=" + base64.urlsafe_b64encode(packed).decode())
```

`wbits=-15` is what makes the output raw deflate. Python's `urlsafe_b64encode` keeps the `=` padding, and the playground accepts it.

A `#spec=` link that fails to decode opens the reader's draft instead, with a problem that names the failing step: `base64`, `deflate`, `utf8` or `too-large`.

## Check a spec before linking it

A link to a spec the library rejects still opens, and the playground lists each problem at its path in the JSON with the library's suggestion. To catch the same problems before you hand the link over, validate the spec as described in [Generating specs](generating-specs.md#the-validate-and-repair-loop).
