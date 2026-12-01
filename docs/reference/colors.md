# Color accessibility helpers

Import both functions from `@opendata-ai/openchart-core`. Supported types are
`protanopia`, `deuteranopia`, `tritanopia` and `achromatopsia`.

## simulateColorBlindness(color, type)

Returns an sRGB hex string using the [Machado, Oliveira & Fernandes (2009)
severity-1.0 matrices](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html).
The simulation decodes sRGB to linear RGB, multiplies by the matrix, clamps
the result and encodes back to sRGB. Achromatopsia uses Rec. 709 luminance
in linear RGB. Invalid colors, including `transparent`, and unsupported
types return the input color unchanged. Partial alpha is not composited;
the returned hex represents the color channels only.

Under the Machado model, tritanopia results are less reliable than protanopia and deuteranopia results.

```ts
simulateColorBlindness('#d62728', 'deuteranopia'); // '#8b7c1f'
simulateColorBlindness('#2ca02c', 'deuteranopia'); // '#968838'
```

## checkPaletteDistinguishability(colors, type, minDistance = 15)

Returns `true` when every simulated pair has a CIE76 distance greater than
or equal to `minDistance`. Colors are simulated and rounded to hex, then
converted to d3-color's D50 CIELAB space. CIE76 is Euclidean distance in
that space, reusing the existing Lab conversion without a separate
color-difference implementation. It is less perceptually uniform than
CIEDE2000, so treat this as a screening heuristic.

**Thresholds now use delta E units, replacing sRGB Euclidean units.** Retune
any explicit thresholds. The default 15 is a heuristic for small categorical
marks, which need more separation than the roughly [2.3-unit just-noticeable
difference](https://colour.readthedocs.io/en/v0.3.16_b/_modules/colour/difference/delta_e.html).
It sits between the confusable deuteranopia pairs measured here (7.15 and
12.04) and the clearly distinct pairs. Blue/orange exceeds 100 under all
three chromatic simulations. Tab10 red/green retains a large lightness
difference under protanopia (37.17), so it passes at the default.

| Pair | Deuteranopia | Protanopia | Tritanopia |
|---|---|---|---|
| `#d62728` / `#2ca02c` | 7.15 (fails) | 37.17 (passes) | 126.23 (passes) |
| `#ff0000` / `#00a000` | 12.04 (fails) | 25.09 (passes) | 137.29 (passes) |
| `#1f77b4` / `#ff7f0e` | 117.69 (passes) | 100.97 (passes) | 100.55 (passes) |

```ts
checkPaletteDistinguishability(['#d62728', '#2ca02c'], 'deuteranopia'); // false
checkPaletteDistinguishability(['#1f77b4', '#ff7f0e'], 'tritanopia'); // true
```

Empty and single-color palettes return `true` when their inputs are valid.
Invalid colors or palettes and unsupported types return `false`.
Non-finite, non-number or negative thresholds fall back to 15; zero is
allowed. Partial alpha follows the simulation's color-channel behavior.

The light stroke palette passes deuteranopia, and the dark stroke palette
passes tritanopia. The remaining array/deficiency combinations fail. See
[each array's result and nearest pair](../design-system.md#categorical-palette)
for all four deficiencies.
Use labels, patterns or dash styles alongside color for series identification.
