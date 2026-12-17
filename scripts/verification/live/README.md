# Live publication controls

From the repository root, with the locked Playwright Chromium installed, run

```sh
bun install --frozen-lockfile
bun run build
out="$(mktemp -d)"
node scripts/verification/live/capture.mjs "$out/live"
```

Use a new directory for each run. Playwright intercepts a private test origin and serves the
local Bun bundle, distribution stylesheet, simulation worker and example Inter Variable font.
No server or site theme is involved. Chromium stays in light OS mode with reduced motion,
1 CSS pixel per image pixel, en-US and UTC. Each fresh page uses explicit `off` or `force`
on white or #09090b. The frozen specs retain their authored overrides.

For a second pass with the display face available, supply your local Schibsted Grotesk
variable font. The manifest records the font bytes by hash. Leave the variable unset for
the Inter fallback run.

```sh
OPENCHART_SCHIBSTED_WOFF2=/path/to/SchibstedGrotesk-Variable.woff2 \
  node scripts/verification/live/capture.mjs "$out/display"
```

The [review cases](../../../plans/done/openchart-v10/verification.md#first-design-review) plus
tile map and bar list produce 84 PNGs. Compare the same filename at actual size across runs.
`manifest.json` records input, asset and image hashes, runtime versions, dimensions, observed
headline faces and ink, per-page timings, warnings, errors and teardown. The table takes
its natural first-page height. The race is paused at the final period. The seeded 2D graph
must paint a nonuniform canvas and hold identical pixels for 15 consecutive frame comparisons.

The command stops on the first failed control and saves the partial manifest. It checks
headline identity, theme and ink polarity, surface size, race state and that hiding each
essential layer changes the screenshot. Check Sankey links and nodes separately. Teardown
checks for remaining content and live workers after two frames. This does not establish
contrast compliance, completeness of individual marks or the absence of retained listeners.

## Publisher measurement

Twelve distinct 360px charts share one three-column page. Seven review charts and five
more frozen charts use `createChart`, which supports in-place `setTheme` in v9. Each flip
changes the publisher class and calls `setTheme` on all twelve. Their titles and ink must
match after every flip. Four warm-ups precede 20 alternating changes. Compare median and
nearest-rank p95 on the same machine. These measurements have no pass threshold.

- `mountMs`, `refreshMs` and `destroyMs` time synchronous browser work.
- `readyMs` includes Playwright round trips, frame waits and inspection, including graph settling.
- `styleMs` is Chromium's style recalculation time across a refresh and inspection.

## v9.18.1 visual assessment

These observations use the bare macOS Chromium controls and the
[publication criteria](../../../plans/done/openchart-v10/product-design.md). They cover stills.

| Control | What to preserve or revisit |
| --- | --- |
| Basic bar and bar list | At 330px the ranking switches from inside to outside labels below the US. Try the bar list's aligned values where width permits. Check the small white figures on teal. |
| Grouped bar | The key follows the group order. Short hydro bars remain visible against zero. The three-line phone title leaves little room to enlarge the key. |
| Line series | Keep endpoint names and values. At 330px the pandemic label crowds the rebound peak and the plot occupies less than half the frame. |
| Scatter | The trend is legible. Several points merge around $12k per student, especially on dark. Test outlines there. |
| Heatmap and maps | The scales stay near the plots. Pale heatmap cells and fine state boundaries are hard to separate. At 330px Maine nearly touches the tile map subtitle. |
| Table | Desktop numbers align. Phone cards keep all fields and search but separate comparable figures vertically. The 330px first page needs 1,406px. |
| Sankey | At 680px outer labels clear the ribbons. At 330–360px halos cover thin flows and the net imports label wraps to three lines. |
| Graph | The network occupies a small central area. Faint edges are harder to trace than nodes, especially on dark. Its 26px phone headline outweighs neighboring 21px chart titles. |
| Race | The final order and values read clearly. Chromium used Times Bold for the title despite loaded Inter. Check font inheritance and the faint period and scale. |
| Byline and broadsheet | The credit and note survive phone wrapping. Preserve the broadsheet rule, distinct surface and peak callout. Watch the small target label near the right edge. |
