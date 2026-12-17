# Playground

The page at `/playground/` lets a reader edit an OpenChart spec as JSON and see it render. Other sites and agents link into it. This guide is for people changing it: where each part lives, which parts outside links depend on, and how to test a change. The link formats for outside users are in [docs/playground-links.md](../../docs/playground-links.md).

## Module map

The page is `src/pages/playground/index.astro`. Its script is `src/scripts/playground/index.ts`; everything else loads from it with `import()`, so the script the page ships up front stays small.

| File | Owns |
| --- | --- |
| `src/scripts/playground/index.ts` | Wiring only: loads the first text, then runs the check and share steps on edits and connects the controls |
| `page.ts` | The page's contract elements, its state and the modules the steps share |
| `check-step.ts` | Checks the editor text, saves the draft, renders or marks the render stale, lists problems, and adds the spec to a mount failure's Report link |
| `stage-controls.ts` | Dark mode, the theme toggle and the width, each redrawing the last good render |
| `share-address.ts` | Rewrites the address to a `#spec=` link after an edit, keeping `theme` and `renderer`; Copy link |
| `usage-report.ts` | The four analytics events, sent once per load or once per problem code |
| `toolbar.ts` | The toolbar's buttons, the theme toggle and the width control, reporting clicks to handlers |
| `load-source.ts` | Picks the first text (`#spec=`, `#json=`, `?src=`, draft, sample), fetches `?src=` within its limits, reads `theme` and `renderer` |
| `link-codec.ts` | Encodes and decodes `#spec=` and `#json=` payloads; stops inflating at 5 MB |
| `share-url.ts` | The 16,000-character share limit and the prefilled issue URL for a mount failure |
| `draft-store.ts` | The saved draft and the slot for the draft a shared link replaced |
| `check-spec.ts` | Judges editor text: JSON syntax, spec sugar, the library's validation, race data |
| `json-locate.ts` | Maps a validation pointer to a range in the authored text |
| `stage.ts` | Mounts a checked spec with `mountDemo`, keeps the last good render, marks it stale |
| `problems-list.ts` | Renders problems and warnings as text; a problem with a range selects it in the editor |
| `editor.ts` | `createEditor`: the textarea behind `EditorHandle` at once, swapped for CodeMirror when its chunk loads, kept if it fails; the Cmd/Ctrl+S and Cmd/Ctrl+Enter shortcuts |
| `editor-codemirror.ts` | The CodeMirror editor (lazy chunk): JSON mode, problem underlines through `@codemirror/lint`, a theme from the site tokens |
| `types.ts` | Shapes shared by the modules |
| `src/lib/playground-templates.ts` | The templates embedded in the page, read from the demo registry |
| `src/integrations/playground-csp.ts` | Writes the page's Content-Security-Policy into `dist/_headers` |
| `src/pages/playground/specs/[...id].json.ts` | Static spec files for `?src=` links from demo figures |

## The link format is a contract

People paste playground links into issues, chats, docs and tools we don't control. Changing how a link is read breaks every link already out there.

- `#spec=<payload>`: UTF-8 JSON, raw deflate, base64url. The decoder also takes standard base64 and `=` padding.
- `#json=<payload>`: percent-encoded JSON, tolerant of a bare `%`.
- `?src=<url>`: an absolute `https:` URL, or a path starting with `/` that resolves to the page's own origin.
- `theme=site` and `renderer=svg|canvas` in the query.
- Precedence: `#spec=`, `#json=`, `?src=`, saved draft, sample.

Add formats and parameters freely; don't change what these mean. `draft-store.ts` has the same rule for its two `localStorage` keys, which hold every reader's draft. `link-codec.test.ts` builds its fixtures with Node's zlib so a bug shared by encoder and decoder can't hide.

The address bar keeps `?src=` until the reader edits or picks a template. Then `share-address.ts` rewrites it to a `#spec=` link, drops `src` and keeps other parameters such as `theme`; it also owns the theme toggle's write to the address, and reads the theme when a share finishes, so a toggle during encoding holds. The page loads its first text with `loadText`, which adds no undo step, so Undo can't empty the editor of a shared spec. The editor is read-only until the first text has loaded, so typing can't be overwritten by the load.

## Limits

| Limit | Value | Lives in |
| --- | --- | --- |
| Share link payload | 16,000 characters | `MAX_FRAGMENT_CHARS` in `share-url.ts` |
| Issue link payload | 6,000 characters | `MAX_ISSUE_LINK_CHARS` in `share-url.ts` |
| Inflated `#spec=` | 5 MB | `MAX_INFLATED_BYTES` in `link-codec.ts` |
| `?src=` body | 5 MB, counted as it streams | `MAX_SOURCE_BYTES` in `load-source.ts` |
| `?src=` wait | 10 s | `SOURCE_TIMEOUT_MS` in `load-source.ts` |
| Debounces | 250 ms check, 500 ms share | `index.ts` |
| Up-front script | about 45 KB gzipped; CodeMirror (about 109 KB) loads after first paint | the build tests |

## Security model

The page renders text from anyone's link, so each layer assumes the others can fail.

- The library validates every spec before it mounts. A color such as `red;position:fixed` or a `javascript:` link is an `INVALID_VALUE` problem, and nothing mounts.
- Strings from specs and the library reach the page through `textContent`, never `innerHTML`.
- `dist/_headers` carries a `/playground/*` Content-Security-Policy that `playground-csp.ts` writes after the build. It lists a sha256 hash for each inline script in the built page and PostHog's script origin. Adding an inline script needs no change; adding an external script or style source does.
- `?src=` fetches with `credentials: "omit"`, so a link can't make the reader's browser send their cookies to a host. Other schemes and relative paths are refused.
- The editor, stage and problems list sit inside `.playground-panes.ph-no-capture`: PostHog autocapture skips clicks there (a click would send the element's text and a link's `href`, and the Report link's `href` carries the spec), and session recordings block the whole region. Their `data-ph-mask` masks text too, but masking alone leaves attributes such as `href` in recordings. Analytics events never carry spec text, data or the `src` URL, and `analytics.ts` strips `src` from page URLs on `/playground/`.

## DOM contract

The e2e tests and the docs select these.

| Element | Selector |
| --- | --- |
| Editor | `#playground-editor`, `aria-label="Spec JSON"`, `aria-busy` until loaded: the textarea at first, then CodeMirror's editable element. Tests reach it through `e2e/playground-editor.ts`, never textarea-only calls. Its pane, `.playground-editor-pane`, gets `data-editor="codemirror"` or `"textarea"` once the swap is done or has failed; the helpers wait for it before writing, since the swap can land mid-action |
| Stage | `[data-playground-stage]`, with `data-stale` when stale and `data-dark="true"` or `"false"` for the mode it rendered in |
| Problems | `[data-playground-problems]`, one `[data-problem-code="<code>"]` per problem; a problem with a range is a `button` |
| Toolbar | `button[data-action="format" \| "copy-link" \| "download" \| "replay" \| "dark" \| "templates" \| "theme"]` |
| Width | `[data-playground-width]`, offering Fit, 360, 600 and 720 |
| Templates | `button[data-template="<demo id>"]` |
| Restore notice | `[data-playground-notice]` with Restore and Dismiss buttons |
| Source note | `[data-playground-source]`, "Loaded from <host>" |
| Share status | `[data-playground-share-status]` |
| Version | `[data-playground-version]` |

## Analytics

Names are in `src/lib/events.ts` and go out through `track()`.

| Event | Property | Sent |
| --- | --- | --- |
| `playground_opened` | `source`: where the text came from | Once per load |
| `playground_rendered` | `kind`: the spec kind | On the first successful render of a load |
| `playground_problem` | `code`: the problem code | Once per code per load |
| `playground_link_copied` | none | After Copy link writes to the clipboard |
| `outbound_clicked` | `destination`: `github`, `target_repo`: `tryopendata/openchart`, `product`: `openchart`, `surface`: `playground`, `link_kind`: `source` | When a reader opens the GitHub issue link |

A property is a code or a kind, never text from the reader.

## Testing

| What | Where |
| --- | --- |
| Unit tests for each module | `src/scripts/playground/*.test.ts`; `check-spec-parity.test.ts` compares `checkSpec` with the compilers on every registry demo |
| Link recipes and example links in the docs | `link-codec-recipes.test.ts`, with fixtures in `fixtures/` |
| The CSP block | `src/integrations/playground-csp.test.ts`, then `tests/build-site.test.ts` and `tests/build-variants.test.ts` check the inline script hashes in `_headers` for the default and keyed builds, and `tests/deploy.test.mjs` checks the header on `/playground/` only |
| Browser behavior | `e2e/playground.spec.ts`, `e2e/playground-security.spec.ts`, `e2e/playground-controls.spec.ts`, `e2e/playground-demo-links.spec.ts`, `e2e/playground-analytics.spec.ts`, `e2e/playground-wiring.spec.ts`, `e2e/playground-editor.spec.ts` (CodeMirror: lazy load, diagnostics, shortcuts, fallback when the chunk fails), and `e2e/playground-editor.ts`, the helper every spec uses to reach the editor |
| Every demo links to the playground | `tests/build-site.test.ts` checks for a link in each non-hero toolbar. `e2e/playground-demo-links.spec.ts` requests each linked JSON file on the catalog page. |

Run one unit file with `bunx vitest run src/scripts/playground/<file>`. Run an e2e file after `bunx astro build` with `PORT_E2E=$(free-port 4400) bunx playwright test e2e/<file> --project=desktop`.
