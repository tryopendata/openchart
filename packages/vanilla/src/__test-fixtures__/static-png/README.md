# Static PNG fixtures

Run `bun run build` followed by `bun packages/vanilla/src/__test-fixtures__/static-png/capture.mjs` from the repo root. The script launches Playwright Chromium, compiles with browser canvas measurements, and calls the existing `exportPNG` with embedded font bytes. It normalizes the exported PNG's color profile to sRGB before saving. `browser-metrics.json` records the browser version and canvas widths. The PNG tests run in Node without a DOM and never generate their own expected images.

The fixtures cover line, bar, table, map, rich multiline annotations and each built-in theme preset in light and dark mode. Further fixtures cover mixed Arabic/Latin text, separate title/body families, compound and truncated labels, whitespace, ligatures and combining marks. Preset font families are bound to the supplied Inter face so browser system-font availability cannot change the comparison. PNG comparisons use premultiplied RGBA because RGB values in transparent pixels have no visual effect. A mean channel difference below 2/255 and fewer than 2.5% of pixels differing by more than 32 allow Skia/tiny-skia edge antialiasing while retaining checks on geometry and text. Dense typography crops additionally use Pixelmatch's antialiasing detection, with fewer than 2.5% differing pixels at threshold 0.1; browser CFF stem rasterization differs from raw outlines.

Font sources and licenses:

- `InterVariable.woff2`: the repository's `examples/public/fonts/InterVariable.woff2`, resaved with FontTools 4.69.1. SIL OFL 1.1, `Inter-OFL.txt` ([upstream](https://github.com/rsms/inter)).
- `Inter-Regular.ttf`, `.woff` and `.woff2`: the same variable face instantiated at `wght=400`, `opsz=14` with FontTools, then saved in each format. These pin identical outlines and advance widths across decoders. Same OFL license.
- `Distinctive.ttf`: the repository's `site/brand/source/fonts/SchibstedGrotesk-400.ttf`. SIL OFL 1.1, `Schibsted-OFL.txt`.
- `SourceSerif4-Regular.otf`: [Adobe Source Serif's release branch](https://github.com/adobe-fonts/source-serif/blob/release/OTF/SourceSerif4-Regular.otf), CFF outlines. SIL OFL 1.1, `SourceSerif-OFL.md`.
- `NotoSansArabic.woff2`: [Google Fonts' Noto Sans Arabic](https://github.com/google/fonts/tree/main/ofl/notosansarabic), instantiated at `wght=400`, `wdth=100` and subset with FontTools 4.69.1 to the mixed-script fixture strings and Latin comparison text. SIL OFL 1.1, `Noto-OFL.txt`. It contains both scripts, so browser fallback cannot hide a shaping error.

To reconstruct the regular Inter formats, install FontTools and Brotli in a development environment, then load the variable WOFF2 with `fontTools.ttLib.TTFont`, call `fontTools.varLib.instancer.instantiateVariableFont(font, {'wght': 400, 'opsz': 14})`, set `font.flavor` to `None`, `'woff'` or `'woff2'`, and save. Python and FontTools are fixture-generation tools only; rendering does not use them.
