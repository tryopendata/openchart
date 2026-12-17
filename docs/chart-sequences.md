# Chart sequences

A chart sequence guides readers through timed views of one line chart. Keep the
data and encodings in a `ChartSpec`. Save the timing, series filters, scale
limits and temporary notes in a separate `SequenceSpec` JSON document. You can
inspect any destination by ID, play the sequence, scrub backward or export a
still.

Run `bun run dev` and open [Charts / Chart sequences](http://localhost:61000/?story=charts--chart-sequences&mode=preview).
Choose **Only North** to see the vertical scale tighten. **Zoom to spring**
keeps that scale and shows the April low of 42. **Full chart** resets the clock.

## Check support and inspect a step

The snippets use the [monthly rates example](../examples/src/data/chart-sequences.ts).
Copy that file next to your code as `chart-sequences.ts`. Its `rates()` builds the
base chart and `sequence()` returns the companion. Install the packages you import.

```sh
npm install @opendata-ai/openchart-core@next @opendata-ai/openchart-engine@next @opendata-ai/openchart-vanilla@next
```

Start without a browser. Use the size you expect to render at, since breakpoints
can change the available annotations and the space for labels.

```ts
import { sequenceAt, type SequenceResult } from '@opendata-ai/openchart-core';
import {
  prepareSequence, sequenceCapability, validateSequence,
} from '@opendata-ai/openchart-engine';
import { rates, sequence } from './chart-sequences';

function read<T>(result: SequenceResult<T>): T {
  if (!result.ok) {
    const issue = result.diagnostics[0];
    throw new Error(`${issue.path}: ${issue.message} ${issue.suggestion}`, {
      cause: result.diagnostics,
    });
  }
  for (const warning of result.warnings) console.warn(warning);
  return result.value;
}

const base = rates();
const size = { width: 640, height: 420 };
const support = read(sequenceCapability(base, size));
console.log(support.series, support.domains, support.annotationIds, support.motion);

const input = read(validateSequence(sequence()));
const plan = read(prepareSequence(base, input, size));
const zoom = read(plan.resolveStep('zoom'));
console.log(zoom.series, zoom.domains.y); // ['North'], [41.2, 58.8]
console.log(sequenceAt(plan.schedule, 7500)); // 500 ms into Zoom
```

- `sequenceCapability` checks the base. Version 1 needs one SVG line panel with
  temporal x (time or UTC), linear quantitative y and a nominal or ordinal color
  field. Use the built-in renderers. Layers, facets, canvas, a playback time
  channel, series search and You Draw It are unsupported. Choose nonblank,
  distinct category names. The renderer reserves `__default__` for an unnamed series.
- `@opendata-ai/openchart-core/schema/sequence.schema.json` describes the JSON
  shape. Pass parsed JSON to `validateSequence` to check structure and timing.
  `prepareSequence` includes validation and checks every view and moving pair
  against the data and layout. A failure returns diagnostics with a code, path,
  message, suggestion and, when known, step ID. The helper above stops on failure.
  An editor can display the diagnostics beside the affected fields instead.
- `plan.base` and `plan.resolveStep(id)` give you read-only destinations. X limits
  are epoch milliseconds. Use `layout` for the settled picture and accessible
  data. `drawMarks` preserves line geometry beyond `plotClip` so a line that
  crosses the window still draws correctly. Check the preparation warnings for
  hidden, thinned or unplaced notes. Repeat preparation at 320 px to check the
  compact view.

## Author independent views

Every step starts from the effective base chart, including its responsive
overrides. Repeat the parts you want to keep. This is the Zoom step in the example.

```json
{
  "id": "zoom",
  "name": "Zoom to spring",
  "atMs": 7000,
  "durationMs": 1000,
  "spec": {
    "transform": [{ "filter": { "field": "Region", "equal": "North" } }],
    "encoding": {
      "x": { "scale": { "domain": ["2024-03-01", "2024-06-01"] } },
      "y": { "scale": { "domain": "filtered", "zero": false, "nice": false } }
    },
    "annotations": [{ "ref": "spring" }, { "ref": "low" }]
  }
}
```

The one optional filter selects whole series by the color field after the base
transforms run. Use `equal` or a nonempty `oneOf`. The example folds columns into
`Region` and `Rate`. Long-form data works with the same companion.

Omit an axis to keep its base limits. Explicit domains are increasing pairs of
ISO dates for x or numbers for y. A `"filtered"` y domain fits the selected
series over the base time span, with padding. The x zoom leaves that fit alone.
Step values for `zero` and `nice` override the base flags. Both default to false
when unspecified. A step with `"spec": {}` restores the full base view.

Give each base and temporary annotation a unique ID. Base annotations appear
unless hidden with `{ "ref": "id", "visible": false }`. Temporary notes in the
companion's `annotations` appear only when referenced. Keep their IDs distinct
from base IDs at every breakpoint. The example pairs a range with a text note
whose `point` matches exactly one plotted observation by region and date.
You can also give a text note literal x and y coordinates.

## Set the clock

Set `version: 1` and supply a `steps` array. Each step has a unique nonblank
`id`, an optional display `name`, absolute `atMs`, `durationMs` and a view
`spec`. Use nonnegative whole milliseconds, strictly increasing starts and no
overlap. A zero duration cuts immediately. Gaps hold the preceding view. At a
shared boundary the new step owns that time. The default easing is `smooth`,
with `gentle` also available.

The reserved `intro` starts at zero and can have its own `spec`. Use `draw` or
`fade` with a duration, or `none` with zero duration (the default). An intro
with a positive duration can stand alone with `steps: []`.

| ID | Start (ms) | End (ms) | Settled view |
| --- | ---: | ---: | --- |
| intro | 0 | 1200 | All three lines |
| band | 3000 | 3400 | March to June highlighted |
| focus | 5000 | 5800 | North alone, with a tighter y scale |
| zoom | 7000 | 8000 | Spring and the April low |
| return | 10000 | 10900 | Full year and all three regions |

Use `sequenceSchedule` from core for timing alone. Delay Zoom by 500 ms and the
same halfway frame moves to 8000 ms. Zoom now settles at 8500 ms and Return
still starts at 10000 ms.

```ts
import { sequenceSchedule } from '@opendata-ai/openchart-core';

const delayed = {
  ...input,
  steps: input.steps.map(step =>
    step.id === 'zoom' ? { ...step, atMs: step.atMs + 500 } : step
  ),
};
const schedule = read(sequenceSchedule(delayed));
console.log(sequenceAt(schedule, 8000).localMs); // 500
```

## Mount and control the chart

Add `<div id="rates" style="max-width:640px;height:420px"></div>` to your page.
Import the player from the optional `/sequence` entry. The host owns the controls.
The [gallery source](../examples/src/gallery/chart-sequences.stories.tsx) shows
the slider, step buttons and live summary.

```ts
import '@opendata-ai/openchart-vanilla/styles.css';
import { createChart } from '@opendata-ai/openchart-vanilla';
import { chartSequence, type SequenceSnapshot } from '@opendata-ai/openchart-vanilla/sequence';

const host = document.querySelector<HTMLElement>('#rates')!;
const binding = chartSequence({ ...input, start: 'manual' });
const chart = createChart(host, base, {
  sequence: binding,
  onSequenceDiagnostic: diagnostic => console.warn(diagnostic),
});

function displayTime({ timeMs, stepId }: SequenceSnapshot) {
  host.dataset.time = String(timeMs);
  host.dataset.step = stepId ?? 'base';
}

const player = chart.sequence;
if (player) {
  const unsubscribe = player.subscribe(displayTime);
  read(player.seek(7500));
  const svg = read(player.exportSVG('zoom')); // Settled still, playhead stays at 7500
  console.log(svg);
  unsubscribe();
}

// Replace the chart and companion together, then use the new controller.
chart.update(base, { sequence: chartSequence({ ...delayed, start: 'manual' }) });
const stop = chart.sequence?.subscribe(displayTime);
if (chart.sequence) read(chart.sequence.seek(8000));

function dispose() {
  stop?.();
  chart.destroy();
}
```

- `subscribe` immediately supplies `{ timeMs, durationMs, stepId, playing, ended }`
  and then publishes changes. Keep the clock out of live regions. Announce
  meaningful changes such as the new axis limits and the April low.
- `play()` starts or resumes, `pause()` holds the frame and `replay()` starts
  over. The end holds until you navigate or replay. `seek(ms)` pauses and clamps
  finite times to the timeline. `goTo(id)` pauses at that exact settled view,
  including `intro`. `showBase()` restores the idle chart at zero with a null ID.
  Unknown IDs and nonfinite times return diagnostics and leave the view intact.
- Manual start is the default. The gallery uses `start: 'visible'` to play once
  when visible and ready. A pending draw or fade holds its opening frame.
  Pausing before entry restores the base. Leaving the viewport or hiding the tab pauses playback.
  Resume explicitly. With reduced motion or `animation: false`, use step buttons
  or seek to show the latest started destination immediately. Replay returns to
  the opening view.
- During a transition, reader inspection pauses and previews clear. On settlement
  the reader reconciles pins with visible observations and drops unavailable
  ones. Keep controls outside the chart container so they retain keyboard focus.

If the host controls series highlights, pass `chart.update(base, { highlight: ['North'] })`
to apply the highlight and the data in one transition. Pass `null` to clear it.
Omitting the option or passing an invalid value keeps the incoming chart's highlight.
All three `Chart` adapters do this for the `highlight` prop.

A rejected initial companion leaves an ordinary chart with `chart.sequence === null`.
An invalid base chart still follows the usual compile error path. A rejected
replacement leaves the previous controller and subscriptions intact. Omit
`sequence` on update to revalidate the existing companion or pass `null` to remove
it. After an accepted replacement, subscribe to the new controller. Resizing and
`setTheme` preserve the playhead. A failed reflow pauses on the last valid frame
until the layout works again. Call `dispose()` above on teardown.

## Frameworks

Pass the same stable `sequence={binding}` and `onSequenceDiagnostic` to the
framework's `Chart` component or provide them in `useChart` options. Read the
controller after mount and check for null. The wrapper owns chart destruction.
Unsubscribe your own listeners when the instance or controller changes and on
unmount. The binding snapshots the companion when you call `chartSequence`.
Create a new binding to apply edits. In React, memoize it by the companion value. `Visualization` also forwards both props for a chart spec.
Use `Chart` or `useChart` when you need its playback controls.

| Framework | Chart component | useChart result |
| --- | --- | --- |
| React | `ref.current?.instance?.sequence` | `chart?.sequence` |
| Vue | `chartRef.value?.instance?.sequence` | `chart.value?.sequence` |
| Svelte | `component?.getInstance()?.sequence` | `controls.chart?.sequence` |

## Export a still

For a browser-free SVG, pass the companion and step ID to the static entry.
The delayed Zoom still shows the destination reached at 8500 ms.

```ts
import { renderSequenceStepSVG } from '@opendata-ai/openchart-vanilla/static';

const still = read(renderSequenceStepSVG(base, delayed, 'zoom', size));
```

On a mounted chart, `player.exportSVG(id)` uses the current size and theme
without moving the playhead. Ordinary `chart.export(...)` calls use the base
chart, including CSV and GIF.

To make a GIF from several complete chart specs, use `exportSpecSequence(specs,
options)` with `SpecSequenceOptions` from `@opendata-ai/openchart-vanilla` and
the optional `gifenc` peer. That API animates data updates between specs.
It does not accept a `SequenceSpec` or record a running sequence.
