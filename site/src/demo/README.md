# Demo player

This directory holds the landing demo player copied from the OpenStudio site at
commit `e0c47fd8`. `react/use-demo.ts` connects an island's controls and state handlers
to `player/controller.ts`. Scripts name controls by role and accessible name.

## Copied files

- `player/controller.ts`
- `player/stage.ts`
- `player/pausable-clock.ts`
- `player/run-script.ts`
- `player/script.ts`
- `player/cursor.ts`
- `player/caption.ts`
- `player/perform-step.ts`
- `player/resolve-target.ts`
- `player/script.test.ts`
- `player/caption.test.ts`
- `react/use-demo.ts`
- `react/DemoControl.tsx`
- `react/DemoPointer.tsx`
- `react/report-demo.ts`
- `styles/demo-pointer.css`

## Local differences

- The site's formatter changes quotes and line wrapping.
- `player/script.ts` uses an opaque local `OperationCall` type because this site
  has no studio operation interpreter. Checkpoints remain in the API.
- `react/use-demo.ts` imports the existing shared `useMotionTools`. That hook takes
  a label alone and reports load failures through `withMotion`, so the player's
  `unavailable` value stays false. A failed load keeps the player in `still`.
- `player/controller.ts` guards chapter and first-step lookups with a `RangeError`
  carrying the demo label and index. This site's stricter indexed access checks
  require those guards.
- `react/DemoControl.tsx` names its button `demo-player-control` (OpenStudio: `btn-sm
  demo-control`), because this site's docs demos already style `.demo-control` and
  have no `btn-sm`.
- `player/reader-input.ts` holds `watchReaderInput` and `CONTROL_ATTRIBUTE`, which the
  controller re-exports, so islands outside the lazily loaded player can share them.
- `DemoPlaybar` was not copied; no island here docks.
- `styles/demo-pointer.css` uses `border-line` and `h-11` for this site's border
  and 44px touch target tokens. Its `@reference` path already matches this site.

`player/stage.ts` reads the site's existing `[data-reveal]`, `data-revealed` and
`data-motion-ready` markers without changes. The hero figure opts out of reveal
and disables its initial chart entrance. Its entrance gate resolves immediately;
`HeroDesk` loads `HeroDemo` lazily after hydration to keep the player outside the
landing page's eager script budget. The chart renders independently.
`HeroDemo` holds player creation until the live chart mounts. `HeroDesk` records
reader input while the chunk loads; that input disables self-play and leaves
Replay available once the player is live. Visibility still
holds the clock while the desk is offscreen or the tab is hidden.

The hero renders no `DemoPointer`, so the player uses its silent cursor. Its one
step clicks Gas after starting on Line + Coal. Reduced motion keeps Line + Coal.
The hero omits the reporting id because delegated landing analytics records only
trusted reader input. Playback events from `report-demo.ts` are available to
future callers that supply an id.
