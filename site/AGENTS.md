# openchart

Instructions for coding agents working in this repository. Keep this file under about 200 lines: it is loaded at the start of every session. Put detail that matters only for one area in a doc and link it from Deeper context.

## Overview

The OpenChart documentation site at https://openchart.steamfield.io: a landing page at `/`, the chart, table and map catalog with live demos and the guides from the repository's `docs/` under `/docs/`, an examples gallery at `/examples/`, a blog at `/blog/` with an RSS feed, and search over docs, examples and posts. Developers and coding agents read it; every page is also served as Markdown and listed in `/llms.txt`. Built with Astro and static React, rendered by the OpenChart packages in this monorepo, and deployed to Cloudflare Pages.

## Commands

Run these from `site/`. They are the only supported way to build, test, and run the site; if a command here is wrong, fix it here in the same change. Dependencies install at the repository root (`bun install`), and the library packages must be built first (`bun run build` at the root).

| Command | What it does |
| --- | --- |
| `make install` | Install dependencies (frozen lockfile when CI is set) and, outside CI, Playwright's Chromium |
| `make dev` | Astro dev server on PORT_WEB (4321) |
| `make lint` | Biome for TS, JS, CSS and JSON; Prettier for .astro files |
| `make format` | Apply Biome and Prettier fixes |
| `make check` | Type-check pages, components and content (astro check) |
| `make test` | Unit and component tests (Vitest) |
| `bunx vitest run <file>` | One unit or component test file, e.g. `bunx vitest run src/lib/docs.test.ts` |
| `make coverage` | Unit and component tests with coverage |
| `make build` | Static build into dist/, then the acceptance tests over it |
| `make preview` | Serve the production build on PORT_WEB |
| `make e2e` | Browser and accessibility tests against the production build |
| `make e2e-timings` | Run the browser tests and rewrite `e2e/shard-timings.json`, the per-file times CI splits its four browser shards by |
| `bunx playwright test <file>` | One browser test file, after a build |
| `make deploy-check` | Build, then serve dist/ through `wrangler pages dev` and check headers, redirects, the RSS feed, the search index files, trailing-slash URLs and the 404 page |
| `make deploy-preview BRANCH=<name>` | Build and upload a preview (needs Cloudflare variables, see Deploy) |
| `make deploy` | Build and upload to production (needs Cloudflare variables, see Deploy) |
| `make clean` | Remove build output, test output and Astro caches |

## Architecture map

```
src/config.ts          product name, URL, version, install commands, landing islands, docs areas and sections
src/landing/           landing copy (headline and section headings) and each section's data
src/content/docs/      catalog pages, one .mdx per chart type, grouped by section
src/content.config.ts  collections: catalog pages plus the repository's docs Markdown (docs/ and docs/reference/) that declares a `section`
src/demo/              copied landing demo player, React hook and playback control
src/demos/             demo specs per section, found by registry.ts; fixtures/ for tests
src/content/blog/      blog posts, one .md or .mdx each; the file name is the slug
src/lib/               GitHub star count at build time (stars.ts), docs navigation and exports, Markdown plugins, demo rendering, gallery entries, blog posts, search index attributes, analytics, consent
src/components/        landing sections and their islands, docs chrome, the Demo figure, gallery tiles, blog parts, the search dialog
src/layouts/           BaseLayout (head, header, footer, analytics), DocsLayout (sidebar, outline, pager) and BlogLayout (byline, JSON-LD)
src/pages/             landing, docs and their .md exports, examples (wall and entry pages), blog (index, posts, tags, rss.xml), tile images (/tiles/*.svg), llms files, social cards, robots, 404, test fixtures
src/scripts/           browser code: theme, copy buttons, demo mounting, gallery filter, search; playground/ is the spec playground (see [docs/playground.md](docs/playground.md))
src/integrations/      pagefind.ts, the Astro integration that writes dist/pagefind/ at the end of every build
src/styles/            global tokens and the demo, landing, tile, gallery, search and blog styles
tests/                 build acceptance suites (build-*.test.ts) and the Pages check (deploy.test.mjs)
e2e/                   Playwright browser and axe tests
public/                static files, including _headers and _redirects for Pages
```

At build time each demo spec is validated with the engine and rendered to static SVG; in the browser `src/scripts/demos.ts` mounts the live chart as it nears the viewport.

## Agent harness

Claude Code is the configured agent. `CLAUDE.md` imports this file. Hooks live in `.claude/hooks/` and are wired in `.claude/settings.json`; `.claude/README.md` describes each one. Path-scoped rules live in `.claude/rules/`. There are no project skills yet; add them under `.claude/skills/`.

| Rule | Covers |
| --- | --- |
| `.claude/rules/engineering.md` | Every TS, JS, Python, Go, Rust and JVM source file |
| `.claude/rules/site/docs.md` | `src/content/**`, `src/lib/docs.ts`, `src/lib/markdown.ts`, `src/layouts/DocsLayout.astro`, `src/pages/docs/**` |
| `.claude/rules/site/ui.md` | `src/components/**`, `src/layouts/**`, `src/pages/**`, `src/scripts/**`, `src/styles/**` |

## Conventions

- Nothing lists pages by hand. A catalog page is one `.mdx` file; a repository doc becomes a page when its frontmatter declares `section`. Navigation, pager, Markdown exports, `llms.txt`, sitemap and social cards derive from the collections.
- A demo is a module under `src/demos/` exporting a `defineDemo` value; the registry finds it. Don't keep a shared list.
- `src/lib/collection.ts` is the only `astro:content` import outside routes. `src/lib/analytics.ts` is the only `posthog-js` import.
- Only components named in `site.islands` may hydrate, and only on the landing page; the build test enforces it.
- Colors are tokens defined in both theme blocks of `src/styles/global.css`.
- Prefer the project's existing patterns and dependencies over new ones. Add a dependency only when nothing in the project already covers the need.
- Keep changes scoped to the task. Mention unrelated problems you notice instead of fixing them in the same change.
- Give each module one responsibility; keep rules independent of I/O and use public interfaces across boundaries.
- Name files for their contents. Keep functions small, with names that read as the steps of the operation; avoid catch-all utils and speculative abstractions.
- Put a file-level doc comment at the top of every source file explaining its role in the system (JSDoc for TS/JS).
- Keep comments about constraints and reasons. Let names and types explain ordinary mechanics, and update documentation when responsibilities change.

Read [code style](docs/guidance/engineering/code-style.md) and [architecture](docs/guidance/engineering/architecture.md) before writing code.

## Guardrails

- Destructive commands, credential-shaped writes and real `.env` writes are guarded by hooks. A block means ask the user; never rephrase a command or use another tool to bypass it.
- Store credentials in environment variables or a secrets manager. Write variable names and placeholders in `.env.example`; ask the user to set real values.
- Load the applicable project rules before changing their area.
- Treat lint diagnostics as work to resolve. Run the project check command before finishing; instructions and hooks do not replace tests.

## Testing

| Layer | Runner | Where | Notes |
| --- | --- | --- | --- |
| Unit and component | Vitest, happy-dom | `src/**/*.test.{ts,tsx}` | `tests/setup.ts` adds jest-dom matchers and Testing Library cleanup |
| Build acceptance | Vitest, node | `tests/build-*.test.ts` | Reads the real `dist/`; runs inside `make build` |
| Browser | Playwright, Chromium, axe | `e2e/*.spec.ts` | Serves `dist/` with `astro preview` on a free port; `scripts/e2e.mjs` builds first when `dist/` is missing |
| Pages | `node --test` | `tests/deploy.test.mjs` | Serves `dist/` through `wrangler pages dev`; needs no Cloudflare account |

The OpenChart packages run for real, so build them first. Tests fake only what they can't control: the PostHog SDK loader and consent store, and browser globals such as a blocked `localStorage`.

- Default to integration tests of observable behavior through public interfaces. Use unit tests for pure logic and a few end-to-end tests for critical journeys.
- Mock only uncontrolled boundaries: third-party services, time and randomness. Match real contracts, including failures.
- A bug fix starts with a reproducing test that fails before the fix. Cover error paths as well as successful operations.
- Await completion or a bounded condition wait, never a guessed sleep.
- Never weaken or skip a test to get green. Read executed and skipped counts; a filter matching no tests proves nothing.

Read [testing](docs/guidance/engineering/testing.md) before writing or changing tests.

## Error handling

Content and demo mistakes fail the build with a typed error that names the file or demo id: `InvalidDemoError` (every validation problem listed), `UnknownDemoError`, `DuplicateDemoError`, `DemoFenceError`, `DemoExportError`, `DuplicatePageError`, `UnknownSectionError`, `InvalidRepoDocError`, `PageLocationError`, and for the gallery `GalleryEntryError` (an entry that breaks a rule) and `WallLayoutError` (an entry order that leaves a hole in the wall). In the browser a demo that cannot mount throws `DemoMountError` with the original as `cause`, and `src/scripts/demos.ts` shows the failure state on that figure. Analytics is optional: a blocked SDK leaves it off without rejecting.

- Never swallow an error or turn failure into apparent success. Handle it where recovery is possible, or pass it on.
- Add operation context when wrapping a failure, and preserve the original cause.
- Write actionable messages: what failed, why and the next step when known. Keep secrets out of messages and logs.

Read [error handling](docs/guidance/engineering/errors.md) before changing failure or recovery paths.

## Debugging

- If a fix hasn't worked after two attempts with no new diagnostic step in between, stop. Write down what you learned, list two or three other root-cause hypotheses, and ask which to pursue.
- Read logs and error output before guessing. `astro build` names the page it failed on; Playwright keeps traces in `test-results/` and a report in `playwright-report/`.
- A stray dev or preview server: `bunx astro dev stop` or `bunx astro preview stop`.

## Deploy

Cloudflare's Git integration builds and deploys the site; GitHub Actions never deploys. Production is https://openchart.steamfield.io, a proxied CNAME to `openchart-de2.pages.dev` in the steamfield.io zone. Pushes to `main` deploy production; every other branch gets a preview.

Pages project `openchart`, settings (recreate them from this list):

- Production branch: `main`. Root directory: `site`. Output directory: `dist`.
- Build command: `cd .. && bun install --frozen-lockfile && bun run build && cd site && bunx astro build`. The site resolves the library packages through their `dist/`, so the root install and the root library build must run before `astro build`. `scripts/__tests__/site-workflow.test.mjs` reads this command and checks that order.
- Build variables: `BUN_VERSION=1.4.2`, `NODE_VERSION=24.21.0`, `SKIP_DEPENDENCY_INSTALL=1`. The last stops Pages running its own install inside `site/`, which has `workspace:*` dependencies and no lockfile.
- Build watch paths: `site/*`, `docs/*`, `packages/*`, `examples/src/data/*`, `package.json`, `bun.lock`, `bunfig.toml`.
- Variables: because `wrangler.jsonc` exists, it is the source of truth for the project's variables and Cloudflare Pages ignores dashboard ones. `PUBLIC_POSTHOG_KEY` (the shared Steamfield public client key) lives in `wrangler.jsonc`'s `env.production.vars`, which reaches production builds while branch previews get none. `astro build` reads `PUBLIC_POSTHOG_KEY` (and `PUBLIC_POSTHOG_HOST` if set) from its environment (`import.meta.env` in `BaseLayout.astro`).

The Site workflow (`.github/workflows/site.yml`) only checks: lint, check, test, build, the browser tests (four parallel shards balanced by `e2e/shard-timings.json` through `E2E_SHARD`) and `make deploy-check`, on pushes and pull requests that touch the site, `docs/`, `packages/`, `examples/src/data/`, `bun.lock`, the root `package.json` or `bunfig.toml`, the workflow itself or `.github/actions/setup-bun/`. Don't mark its check required: it is path-filtered, so a pull request that touches none of those paths never runs it and would wait forever.

Manual uploads: `make deploy-check` needs no account. `make deploy` and `make deploy-preview BRANCH=<name>` remain for uploading from a machine; they need `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exported and stop before building when one is missing. `make deploy-preview BRANCH=main` stops too: `main` is production, so use `make deploy`. Both run the workspace's wrangler (`bunx --no-install`) and never download one. Agents never deploy: no `make deploy*`, no `wrangler pages deploy`.

Public build-time values (`PUBLIC_POSTHOG_KEY`, `PUBLIC_POSTHOG_HOST`) come from the environment of `astro build` (`env.production.vars` in `wrangler.jsonc` on Pages production builds). Response headers (asset caching, security headers, the RSS content type) are in `public/_headers`; redirects are in `public/_redirects`, and `tests/deploy.test.mjs` checks every rule and that none hides a built page. `/pagefind/*` keeps the default revalidating cache because `pagefind.js` and `pagefind-entry.json` are not content-hashed. `scripts/__tests__/site-workflow.test.mjs` at the repository root guards the workflow's invariants and this section's build command (run with `bun run test:scripts`).

## Analytics

`src/lib/analytics.ts` is the only module that loads `posthog-js`. `BaseLayout` passes it `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST` (empty host means PostHog US cloud); without a key the SDK never loads, which is the state in dev, tests, CI and previews. Consent comes from the shared Steamfield banner (`src/lib/consent.ts`, the `sf-consent` cookie on `.steamfield.io`, linking `https://steamfield.io/privacy`): until the visitor accepts, PostHog runs cookieless (pageviews, autocapture clicks without input values, web vitals; no URL hashes, no feature flags, no Logs extension) and stores nothing; after Accept, PostHog enables cookies across `.steamfield.io`, heatmaps, and masked session recordings with console logs (masking all inputs and `[data-ph-mask]` on the search input, results and status, with no network payloads or headers). A withdrawal stops recordings/heatmaps and clears stored data, including on bfcache restore. The header and footer carry the GitHub star button from `@steamfield/ui`: its count is fetched at build time (`src/lib/stars.ts`, with `GITHUB_TOKEN` when set) and `enhanceStarButtons` in `BaseLayout` refreshes it in the browser on idle, so every page asks api.github.com for the public star count (the visitor's IP reaches GitHub; the shared privacy page covers it). The e2e specs import `test` from `e2e/test.ts`, which answers that request with a stub so runs never hit GitHub's rate limit. Every event carries `site: "openchart"`. Event names are in `src/lib/events.ts`; send them with `track()`. The `src/lib/analytics-*.test.ts` suites cover setup, consent, capture and remote configuration with real `posthog-js`, `tests/fixtures/posthog/remote-config.json` and `everythingOn`. The analytics and CSP cases in `tests/build-variants.test.ts` share one keyed build. A separate probe checks the keyless build. The Chromium tests live in `e2e/analytics.spec.ts`.

- `outbound_clicked` records activations of OpenChart GitHub repo links with the canonical repo, product, surface and link kind.
- `install_copied` records successful install command copies on the landing page and in blog posts, with the section and package manager when available.

## Build workarounds

| Where | What and why | Remove when |
| --- | --- | --- |
| `tests/build-variants.test.ts` | The "adding a docs page" probe copies the site to a `.site-probe-*` directory beside `site/`, not the OS temp dir, because the workspace hoists dependencies to the repository root and Node finds them by walking up | Dependencies install inside `site/` |
| `astro.config.mjs` | Astro and Vite caches are per checkout in `.astro-cache/` and `.vite-cache/`, so worktrees sharing a symlinked `node_modules` don't share a cache | Worktrees stop sharing `node_modules` |
| Repository root | The site resolves the OpenChart packages through their `dist/`, so `bun run build` at the root must run before any site command | The packages export source for the site |

## Deferred

- A pull request comment with the preview URL.

## Pending user actions

Steps only a human can do, in order. Check here before reporting one of these as a problem. The Pages project `openchart`, its Git integration and the `openchart.steamfield.io` domain exist and the site is live.

1. Add the site to the Steamfield product registry and privacy page (`steamfield.io/privacy`), which live in another repository. The entry: name `OpenChart`, URL `https://openchart.steamfield.io`, `site: "openchart"`, consent cookie domain `.steamfield.io` (the `sf-consent` cookie).
2. Verify `openchart.steamfield.io` in Google Search Console and submit `/sitemap-index.xml`.
3. Repoint the Ladle links in `docs/*.md` (the build rewrites them today), and decide whether to retire the Ladle GitHub Pages deploy (`.github/workflows/deploy-examples.yml`). Ladle itself stays as the local development harness. The root `README.md` already links to the site.

## Deeper context

Read the engineering guidance before writing code; read the other docs when the task needs them.

| Need | Read |
| --- | --- |
| Engineering rules for every agent | [docs/guidance/engineering/](docs/guidance/engineering/index.md) |
| Where things live, docs pages, Markdown, islands, theme, social cards, gallery and tiles, search, blog | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| The playground: modules, link format contract, limits, security, tests | [docs/playground.md](docs/playground.md) |
| Hooks and settings | [.claude/README.md](.claude/README.md) |
| Quickstart | [README.md](README.md) |
