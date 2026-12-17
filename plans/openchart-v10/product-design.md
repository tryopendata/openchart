# Publication design and UX

A reader should be able to identify the measure, compare the marks and find the source on a narrow screen or in an exported still. OpenChart controls how the supplied elements read together. Preserve the author's strings, data, ordering, domains, grouping, precision, units, series identity, annotations, emphasis, legend settings, watermark, credits, interactions and requested dimensions. Leave absent content absent. Never infer a headline, highlighted category, denominator or source.

## Design decisions

An established convention is sufficient reason for a default. The comparison renders test its implementation. A particular typeface, gap or blue still needs visual judgment.

| Decision | Basis | Implementation constraint |
| --- | --- | --- |
| Establish a common reading order from eyebrow, headline and explanation through plot to notes and attribution | [ONS chart text](https://service-manual.ons.gov.uk/data-visualisation/guidance/chart-text) and [Amanda Cox on hierarchy and annotation](https://www.datawrapper.de/blog/amanda-cox-bloomberg) | Give the frame one leading edge, independent of plot gutters. Collapse missing roles and their gaps. Keep supplied text in stills. Preserve explicit alignment, prefix and placement. |
| Let mark lengths and position carry comparisons | [ONS axes and gridlines](https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines) | Keep the existing common zero for ordinary length bars, distinguish the signed baseline and keep floating intervals intact. Quiet guides must still let readers estimate values. Preserve authored domains. |
| Use restrained emphasis, nearby labels and identifiable keys | [The Economist on visualising data](https://www.education.economist.com/blog/interviews/tips-for-visualising-data-like-the-economist) and [Urban Institute on chart communication](https://datacatalog.urban.org/10-things-a-good-chart-communicates-a2245c0bef23) | Prefer existing direct-label modes when they fit. Keep an ordered key where needed and allowed. Preserve user-selected highlights, stack order and legend visibility. No new automatic ranking or series selection. |
| Separate identity, magnitude, sign, context and interaction | [ONS use of colour](https://service-manual.ons.gov.uk/data-visualisation/colours/using-colours-in-charts) and [W3C use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) | Maintain categorical slot identity across stroke/fill variants. Sequential ramps express magnitude. Distinguish sign and missingness through position, text, patterns or shape as appropriate. Keep focus visible over each surface. |

## Reference treatment to trial

Use a plain surface with no new card, border, shadow, decorative rule or masthead. Use dark ink for the claim, quieter regular text for context, a slightly stronger zero line than other guides, and tabular numerals for aligned values where the font supports them. Keep transparency and named preset treatments. Use the same numeral features in measuring and painting.

| Role | First candidate | Control and fallback |
| --- | --- | --- |
| Headline | Schibsted Grotesk, 26px, 700 with Inter and system sans fallbacks | Compare Inter at 26/700 and v9 Inter at 26/600. Load both faces explicitly in the review harness. Verify neither loaded, a late load and server metrics. Ship a family stack with self-hosting instructions. Prefer Inter-first if the candidate only works with the site font. |
| Supporting text | 15px regular subtitle, 13px ticks, 14px ranking values, 13px column values, 12px source | Current subtitle 14px, ticks 12px, bar values 11px, column values 10px. Keep existing responsive scaling and authored overrides. Check small text against [ONS typography](https://service-manual.ons.gov.uk/data-visualisation/build-specifications/typography). |
| Frame | Keep 20px padding and 6px text gap. Trial 20px before plot and 14px before footer | Start compact figures with existing 16px and 12px gaps where applicable. Use measured available height to revert larger default gaps if they cost a required row, key or footer. Retain the existing `CRAMPED_TITLE_SCALE` rule for short frames. |
| First series | Stroke `#0066A7` and fill `#2278AE`. Dark stroke `#75C2F2` and fill `#67B6E7` | Compare with the v9 palette. Approve all six pairs together, extended sequence, muted and accent-neutral paths, ramps, sign, no-data, annotations, focus, selection and tooltip roles in both modes. Keep existing roles wherever a change yields no improvement. |
| Rankings | Trial square free ends and a shared right-aligned column for simple single-series rankings that already show values | Compare with 2px free ends and adaptive placement. Keep nominal band padding 0.25. Keep explicit radius, value placement, grouping, stack seams and zero behavior. No new placement API. |

Review the same 12 references in [verification](verification.md) side by side. The first acceptance artifact is a real-render contact sheet with a recorded choice for each row, the final role table in both modes and one narrow failure example per changed fitting rule. No further broad round of hand-drawn mocks is required.

## Layout policy

1. Resolve authored overrides before prediction. In `packages/core/src/layout/chrome.ts` and the local layout passes, use identical family, size, weight, line height and tracking for measuring, reserving and drawing. Match actual available plot width after gutters. Respect fixed sizes and existing growth rules.
2. Wrap supported text, reclaim unused bands and discretionary gaps, then reduce redundant automatic ticks while retaining reference points. In automatic modes try existing alternate label positions or an allowed key. Check bounds and collisions again. Honor forced placement and explicit hide/show settings.
3. If the frame still cannot fit, use the family's existing documented overflow, scrolling or suppression behavior. Limit new suppression to redundant automatic labels whose values remain recoverable in the published medium. Keep the full accessible value. A tooltip cannot rescue a static figure. If required content would disappear, reject that default for the case and retain the compatible fit. Document any pre-existing impossible dimensions with the actual output.
4. For bars, share one measured label plan between `charts/bar/{labels,label-plan,compute}.ts` and space reservation. Measure formatted extremes, signs, short and zero bars and long categories. A value column must leave the scale readable. Otherwise keep the adaptive solution. For inside labels choose a qualifying ink against the composited mark or try an outside position when permitted. Audit `pickLabelColor` consumers together.

## Family acceptance

| Family | Reader task and failure to catch |
| --- | --- |
| Bar, column, grouped, stacked, histogram, bar list, range, pyramid and lollipop | Compare against a common baseline where appropriate. Keep bin boundaries, range endpoints, relative group spacing and signed labels. No value drift between predicted and drawn bounds. |
| Lines, areas, rules, text, layers, facets and sequences | Trace a series from key or endpoint. Keep shared axes aligned, uncertainty visible, leaders clear and the chosen sequence step intact. |
| Scatter, dots, beeswarm, tick strips, density and error bars | Recover individual points and intervals, including at overlap. Check composited contrast in SVG and supported canvas paths. |
| Pie, donut, waffle and parliament | Identify small parts and their order. Keep leader lines, category cues and overflow keys usable. |
| Calendar, heatmap, tile map and geographic map | Match a cell or region to a labeled scale. Distinguish missing from zero. Retain hatch, borders, focus, pan and zoom where supported. |
| Tables, cell bars and sparklines | Scan numeric columns and comparable domains. Keep headers, totals, sort and search usable after reflow. |
| Graph and Sankey | Follow a connection in a dense scene. Check essential links, nodes, focus and labels in the live renderer, including graph 3D. |
| Races | Track entities and aligned numbers through reordering. Check initial, middle, paused, settled and reduced-motion states. |

The previous design study exposed concrete regression cases. On white, the proposed scatter blue at 72% opacity reached roughly 2.92:1 and a gray flow at 42% reached 1.52:1. The old teal with white labels reached 3.80:1. At 320px, scaled tile and heatmap text fell below 11px. Recreate these conditions in the renderer. Change essential outlines, opacity, placement or available space before accepting the affected roles. These measurements describe the study only.
