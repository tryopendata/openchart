# Demo player

This directory holds the landing demo player copied from the OpenStudio site at
commit `e0c47fd8`. `react/use-demo.ts` connects the hero, motion and edit islands
to `player/controller.ts`. Their scripts use `wait`, `click` and `drag`.

## Copied files

- `player/controller.ts`
- `player/stage.ts`
- `player/pausable-clock.ts`
- `player/run-script.ts`
- `player/script.ts`
- `player/cursor.ts`
- `player/resolve-target.ts`
- `player/script.test.ts`
- `react/use-demo.ts`
- `react/DemoControl.tsx`
- `react/DemoPointer.tsx`
- `styles/demo-pointer.css`

## Local differences

- The site's formatter changes quotes and line wrapping.
- `react/use-demo.ts` uses the site's `useMotionTools` hook. A failed motion load
  leaves the player in `still`.
- `react/DemoControl.tsx` uses `demo-player-control` because the site's docs demos
  already style `.demo-control`.
- `player/reader-input.ts` holds the dependency-free trusted-input watcher and
  `CONTROL_ATTRIBUTE`. Eager islands share this input rule with the lazy player.
  Removed the controller re-exports; consumers import this module directly.
- Removed `react/report-demo.ts`, the `id` option and controller event reporting.
  No island supplied an id. Delegated landing analytics records trusted reader input.
- Removed `player/caption.ts`, its tests, step captions and `caption`/`onCaption`
  state and callbacks. No island rendered a caption or playbar.
- Removed the unused `chapter`, `paste`, `dropFile`, `hover`, `scrollWithin`,
  `move`, `type` and `settle` builders and their runner branches. Removed tests
  for those deleted steps and kept timing tests for `wait`, `click` and `drag`.
- Removed the unused target `proxy` metadata.
- Removed checkpoints, `seek`, `applyCheckpoint`, chapter indices and chapter
  timing. Every script on this site is a flat list that replays from its start.
- Removed `perform`, `player/perform-step.ts` and standalone reader-step handling.
  The islands handle reader gestures through their charts and controls.
- Removed `DemoDock.wholeIsland`, the docked-true branch and the missing-stage
  warning. Existing hero and motion callers pass `docked: null` until ready and
  `false` afterward. The `stageRef` field remains compatible with those callers.
  `DemoPlaybar` was never copied.
- Removed the unused coarse-pointer query export and constant `unavailable` flag.
- Removed the control's unused custom labels, extra class and optional-Replay branches.
  Every island uses the shared labels and supplies Replay.
- Removed cursor placement for seeking and carried-file state, markup and CSS.
  The edit island still renders `DemoPointer`; the hero and motion use the silent cursor.
- `player/resolve-target.ts` also accepts a `testId` for a decorative drag target.
  The edit proxy has `aria-hidden` and no image role. Role targets still exclude
  elements hidden from assistive technology.
- `styles/demo-pointer.css` uses this site's border tokens and 44px touch targets.

The player waits for the section's reveal and holds its clock while the island
is offscreen or the tab is hidden. Reader input stops self-play; Replay resets
and plays the script again. The edit island previews drag frames and commits the drop through its
`onEdit` handler. It settles a preview before a reader takes over.
