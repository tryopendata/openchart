# Publication design review

## Which treatment to use

Keep the title at 26px and give it Schibsted Grotesk at 700. Keep Inter for the body. A publisher who specifies one family gets that family throughout, unless a separate title family is set. The measured face trial kept the same line breaks in 60 matched browser and server comparisons. Inter remains the first fallback. OpenChart does not fetch either font.

Use the blue and ochre palette in the [upgrade table](../../../docs/migrating-v10.md#series-colors). In the six-slot trial, the stroke and fill sets in both modes cleared the existing 15 ΔE guard in each of the three color-vision simulations. Darkening every stroke reduced the closest deuteranopia distance to 7.05. Leaving qualifying strokes alone restored it to 16.52. Keep the key, direct labels, outlines and missing-data hatches. The palette alone does not separate all series in grayscale.

Keep the existing 20px outside padding and 6px text gap. Keep the 16px and 12px gaps around the plot. The trial with wider gaps left too little room for guides, especially in the line chart. Fit category ticks before dropping labels. Respect explicit sizes.

## Evidence by family

The [live controls](../../../scripts/verification/live/README.md) cover 14 examples at 330, 360 and 680px in both modes. The first review compared v9, the proposed theme by itself and the theme with family changes. Review the bare mount separately from the site's theme, which chooses its own typography and colors. Ratios below apply to the measured samples and specified surfaces.

| Reference | Decision and evidence | Limits |
| --- | --- | --- |
| Simple ranking | Align all ten numbers at 14px/600 and square the ends when both fit tests pass. Light value contrast rose from 3.80 to 4.81. | The column costs 52px. At 330px the plot retains 168px. Use adaptive placement when short of space or with signed data. |
| Grouped comparison | Keep the years horizontal and the 350 guide at 330px. In horizontal groups, take space from gaps first and keep each value on its own row. | Extremely dense automatic groups can reach 9px or omit a colliding value. A narrow key can collapse. |
| Bar list | Balance the title without moving the four groups or their twelve values. | Keep numbers visible. The pale authored tracks and yellow fill have little contrast. |
| Three lines | Recover the eight desktop y labels. Move the automatic range label away from the phone peak. First and second drags ended without a jump. | The measured phone clearance was at least 4.36px. A fully constrained annotation can still cover data. |
| Bubble and scatter | Keep ordinary opacity at 0.85. In dense cases the light blue sample rose from 2.74 to 3.45. Give moving names a surface halo. | At most one neighbor moves to make room. Crowding can still hide a point. |
| Heatmap | Keep the ordered key and the eight years. The dark blue maximum rose from 2.53 to 3.15. | The palest cells have low contrast. Preserve separate missing and zero cues. |
| Byline and credits | Keep the byline, source and full note, which spans three, two and one lines at the three widths. | Keep the bottom axis in hairline ink so it does not compete with signed zero. |
| Choropleth | Separate neighboring equal fills. Scale the casing by the median projected short side so it does not cover small countries. | At desktop size only two pixel centers fall inside Ireland in the growth fixture. A larger map is needed to show detail. |
| Tile map | Leave space below the subtitle. Fit 11px compact codes. The weakest measured text reached 4.60 light and 4.79 dark. | Some narrow layouts put the subtitle unit on a separate line. |
| Table | Strengthen search and pager outlines. Keep dividers quiet. The light control border rose from 1.19 to 4.83. | Narrow exports retain the priority columns. |
| Sankey | Keep the 14px subtitle. Use halos on labels and connect displaced names to their nodes. The weakest ribbon reached 3.06 light and 3.09 dark. | Some links need full opacity, which can hide crossings. |
| Graph | Use the resolved heading size in HTML. The 330px header shrank from 162px to 111px. In the 1× Chromium checks the weakest sampled canvas and WebGL link cores reached 3.20 and 3.24 respectively. | Antialiased edge pixels can be weaker. Very short hosts still have a minimum surface. |
| Race | Fit the year once per run. Keep tick text steady while gridlines fade. Brazil cleared the year by 22.20px or more at 330px. | Checked 881 positions per width and mode. Longer authored period names can need more space. |
| Broadsheet | Keep the preset's own face, masthead and paper. Fit the reference text contrast independently. | Rerun with the publisher's fonts before signing off on exact line breaks. |

## Detached output

Across the 294 frozen routes, the promoted treatment kept the marks and keys. At 330px the annotated column's October hiring note moved intact to numbered footnote 1 in both modes. The historical SVG comparison specifies the original year ticks explicitly. Current default output recovers intermediate quarters where they fit. The 28 paired raster exports showed no new clipping or lost information. Existing tight map footer spacing and faint secondary labels remain worth checking on other fonts.
