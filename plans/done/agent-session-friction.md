# Remove the friction found in the issues #261–#267 session

Status: done, 2026-12-30, in #281 (items 1, 2, 6 and 7), `~/.claude/AGENTS.md` (item 4) and `ce` 6.4.1 (item 5). Item 3 was cut in review.

## Goal

The next agent session in this repo should wait less on tests, see the repo's invariants before it designs a change, and avoid the hand-written workarounds this session needed. An item stays in this plan only if it does one of those without adding much to maintain or to read. No new skill, agent or hook, and no changes to rr or `~/.codex`.

## Evidence sources

- Main transcript: `/Users/riley/.claude/projects/-Users-riley-Projects-openchart/37960bfd-eca0-4cc6-9b2d-63a7fe2e9562.jsonl`. It is 17 MB, so grep it by the UTC timestamps quoted below.
- Review reports: `/Users/riley/.claude/projects/-Users-riley-Projects-openchart/37960bfd-eca0-4cc6-9b2d-63a7fe2e9562/subagents/`.
- Timeline of every call with its duration: `/private/tmp/claude-501/-Users-riley-Projects-openchart/37960bfd-eca0-4cc6-9b2d-63a7fe2e9562/scratchpad/tl.txt`.
- Timing logs, same folder: `par.log`, `v4.log`, `site-w4.log`, `prod-w4.log`, `m1-w4.log`.
- The finished plan of that session: `/Users/riley/Projects/openchart/plans/done/issues-261-267.md`.

The session ran from 05:13 to 09:17 UTC on 2026-12-30.

## Item 1. Run the browser suites with parallel workers

### Evidence

`playwright.config.ts` sets `workers: 1` with the comment "Run serially so the Ladle dev server and chart rendering are deterministic". It dates from a commit that added 8 screenshot stories (`d8636ec5`). `site/playwright.config.ts` also sets `workers: 1`. `.github/workflows/ci.yml` says the four CI projects take 11 to 15 minutes.

What the serial runs cost in the session: a mobile run hit its 598 s limit with 86 tests not run (07:49:34), and the rerun of the narrow project plus the site suite took 29 minutes (08:05:26 to 08:35:08), 24.8 of them in the site suite.

Measured after the session on `main` at `06da7750`. The four projects were never run serially in one go here, so their serial time is CI's figure:

| Run | Host | Result |
| --- | --- | --- |
| a11y, invariants, mobile, narrow; `--workers=4` | m4-mini | 650 passed, 17 skipped, 3.6 min |
| The same again | m4-mini | 650 passed, 17 skipped, 3.6 min |
| The same | prod | 650 passed, 17 skipped, 6.6 min |
| The same | m1-mini | Stopped unfinished after more than 12 minutes. The plan does not add this host. |
| Site, one worker (in the session, 08:05) | m4-mini | 1,282 passed, 50 skipped, 24.8 min |
| Site, 4 shards at once with `E2E_SHARD` | m4-mini | 1,282 passed, slowest shard 7.8 min |
| Site, `--workers=4` | m4-mini | 1,282 passed, 50 skipped, 7.8 min |
| Visual, `--workers=4` (only 2 files, so 2 workers) | m4-mini | 185 passed, 2.7 min, no faster than serial |

### Change

- `package.json`: add `test:browser`, which runs the four projects CI runs with `--workers=4`.
- `.claude/hooks/prefer-rr.mjs:16`: add `browser` to the `test:(...)` pattern, with a case in `scripts/__tests__/remote.test.mjs`. Otherwise the new command starts four Chromium workers on the laptop.
- The site needs no code, since `site/scripts/e2e.mjs` forwards arguments: `node scripts/e2e.mjs --workers=4`. Four workers took as long as four shards.
- `.claude/rules/verification.md`: replace the site browser example with one full command per suite. Each works on either host, which means it exports the Playwright override only on Linux and installs Chromium first. State here, once, that `prod` is tried first, that rr syncs after it gets the lock, and that a time limit has to cover the wait for a host plus the run.
- `AGENTS.md` command table: one row for `test:browser`, without timings.
- Leave both configs and CI at one worker. CI runners were not measured. `test:visual` stays local: it gains no speed, and its diff images would end up on the other machine.

### Done when

Each documented command passes twice on `m4-mini` and twice on `prod`, with the host recorded from rr's result line. The site suite has not been run on `prod` with four workers yet. The hook blocks a bare `bun run test:browser`, and `bun run test:scripts` passes.

### Risk

Parallel pages compete for CPU, so a timing-sensitive spec could flake. Two clean runs aren't proof. If a spec fails under four workers and passes alone, fix the spec or lower the count.

## Item 2. Load the repo's invariants into Claude Code sessions

### Evidence

`AGENTS.md` has 11 invariants, including "A re-render keeps interaction state" and the rule that a change to one mount is checked against its siblings. Claude Code loads `.claude/CLAUDE.md`, which never mentions `AGENTS.md`. The main session never opened openchart's `AGENTS.md`: its only `AGENTS.md` read before the review was openstudio's (05:14:54).

The lane 2d brief that session wrote (`plans/done/issues-261-267.md:232`) asked for `onMarkLeave` on "cleaning up while hovered", and cleanup runs on every render. The mark selection review (`agent-abb6f669f2c200320.jsonl`, finding 1) reproduced hover flicker and a chart that stopped responding. Line 269 of the plan records that the replacement undid what the brief asked for. The fix took from about 07:02 to 07:18.

This shows the rule was missing from context, not that loading it would certainly have prevented the mistake. The Codex lanes do load `AGENTS.md`, and lane 2d still followed the brief.

`site/CLAUDE.md` already begins with `@AGENTS.md`, so the import pattern is in use here.

Scoped rules can't be relied on to be present. The transcript's `nested_memory` attachments show them loading at 05:13:59 and 05:23:02. The first time only Bash calls had run, so a Read call isn't required, and what triggers them isn't established. After the compactions at 05:44, 06:31 and 07:08, no scoped rule loaded again before 09:25, `verification.md` included, though that stretch held most gates and the release. `testing.md` never loaded, although the session wrote many tests.

The invariant about re-renders lists focus, selection, camera and other state, but not hover, which is the state that broke.

Always-loaded size today: `svg-animation.md` 13.7 KB, `visual-regression.md` 2.9 KB and `releasing.md` 2.7 KB have no `paths:` frontmatter. `AGENTS.md` is 6.7 KB.

### Change

- `AGENTS.md:45`: add the hovered mark to the re-render invariant. Chart keeps it in `interactions/mark-hover.ts`, and wiring cleanup never reports a leave.
- `.claude/CLAUDE.md`: import `@../AGENTS.md`, and delete what both files say (command list, rr paragraph, codebase map section). Keep the package layout and conventions, which Codex reads from there.
- `AGENTS.md:3-8`: reword the opening so it makes sense when imported. Codex is told to read `.claude/CLAUDE.md` for the package layout and conventions. Everyone is told to search `docs/codebase-map.md` for a feature or function name instead of reading it whole (item 7).
- `verification.md`: remove its `paths: **/*` so it always loads (2.5 KB).
- `svg-animation.md` (13.7 KB): scope it to `packages/vanilla/src/**`, `packages/core/src/styles/**`, `packages/core/src/motion/**` and `packages/engine/src/compiler/animation.ts`. `AGENTS.md:10-13` already says when to read it, and `AGENTS.md:53-54` keeps its main rule in context.
- `releasing.md` (2.7 KB): scope it to `scripts/release.mjs`, `CHANGELOG.md` and `packages/*/package.json`, and add it to the rules list in `AGENTS.md`.
- `visual-regression.md`: leave it as it is.

Net always-loaded change: about +9.2 KB and -16.4 KB, before the duplicates come out.

### Done when

A fresh Claude Code session shows `AGENTS.md` and `verification.md` in its `instructions` attachment and not `svg-animation.md`. The loaded total is smaller than today's. A fresh Codex session, asked where a new mark renderer goes and how to run the browser tests, answers both correctly.

## Item 3. Cut: a command that prints what the compiler did with a spec

The post-mortem reply claimed about 18 throwaway render or compile scripts in the session and some in 10 of 21 longer sessions. That count was wrong, because it included lane briefs and real tests. Sorted by hand it was about eight.

The review found there is little to save. The best case, a before/after image of one chart, took 28 seconds (05:48:43 to 05:49:11). Each probe has its own specs, which the agent would still write, and interaction probes need a browser anyway.

## Item 4. Tell agents to put long commands in the background

### Evidence

Shell calls sent in one message ran one after another. At 07:39 three calls took 120, 267 and 199 s in sequence. At 06:21 a remote gate took 344 s and the local gate started only after it, for another 192 s. Across seven such groups, the time beyond the longest call was 981 s. That is an upper bound, since some later calls needed the earlier one's result. At 06:37 and 07:10, a file read waited 345 s and 223 s behind a gate.

### Change

One bullet in `~/.claude/AGENTS.md` under "Running tests", for Claude Code: start a command expected to take over a minute with `run_in_background`, because foreground shell calls sent together run one at a time. Commit first, or leave the tree alone until the sync finishes, because a queued remote run tests the files as they are when it starts. Any time limit has to cover the queue as well as the run.

The sync risk is real: in `prod-w4.log` the run waited 267 s for the lock before it synced.

### Done when

The bullet is in the file. Whether it works shows only in the next long session, so check that transcript for remote gates sent in the foreground.

## Item 5. Two fixes in the `ce` plugin

### Evidence

`plan_graph.py land`: at 05:42:09 it failed with "The following paths are ignored by one of your .gitignore files: plans", undid the merge, and the session wrote its own `land.sh`. The plan was tracked with `git add -f` inside a folder listed in `.git/info/exclude`. Reproduced in an empty repository: `git check-ignore -q` returns 1 for a tracked file, so `plan_in_repo` (line 864) treats it as committable, `git add -- <plan>` (line 895) exits 1, and `git add -u -- <plan>` exits 0 and stages it. `test_plan_graph.py:451` covers an ignored, untracked plan only.

Regression files: `shared/lane-dag.md:88` says each lane owns a new `<module>-regressions.test.ts`. This repo's `scripts/test-layout.mjs` rejects that name, and `skills/writing-tests/SKILL.md:126` in the same plugin says not to create sidecar files. Lanes 1a, 1b and 1d each reported a sidecar that had to be folded in (05:41:56, 05:43:27, 05:50:48).

### Change

In `/Users/riley/Projects/ce/plugins/ce`:

- `shared/scripts/plan_graph.py:895`: use `git add -f --`. `plan_in_repo` already returns `None` for an ignored, untracked plan, so this can't add one by accident. Checked in an empty repository: it stages a force-added plan whether or not it was ever committed.
- `shared/scripts/test_plan_graph.py`: cases for a plan in an ignored folder that is tracked and committed, and one that is staged but never committed.
- `shared/lane-dag.md:88`: keep the separate file, since the scaffold's tests must stay read-only to lanes, but name it for the behavior it covers and to fit the repo's test naming rules. Update the mention at line 145.
- Bump the version in both `plugin.json` files and `.claude-plugin/marketplace.json`, and run `scripts/check-manifests.sh`.

The fix isn't live until it is pushed, which needs Riley's approval.

### Done when

The new test fails before the change and passes after it, and the full `test_plan_graph.py` passes.

## Item 6. An update command for the frozen output hashes

### Evidence

Nothing in the repo writes `scripts/verification/v10-output.json`. When 18 of its hashes changed (07:21), the session wrote a script to update them. An earlier session (`4abae286`) also looked for a generator. The other expected-output records already say how to update them when they fail, or have a standard command, so the table this item first proposed is cut.

### Change

`scripts/__tests__/publication-controls.test.mjs`: the test already computes every hash. With `UPDATE_V10_OUTPUT=1` it writes the changed ones back and prints their case names. The failure message names the variable and says to compare the SVGs with `main` first, using `scripts/verification/capture.mjs` in both checkouts.

### Done when

On an unchanged tree the update writes nothing. A deliberate change to one render fails without the variable, and with it updates only that render's cases.

## Item 7. Describe the codebase map as something to search

Folded into item 2. The map is 156 KB and `.claude/CLAUDE.md` lists it under "Read these first". The session's attempt to read it (05:13:35) returned a 2 KB preview, and every later use was a grep. The benefit is small, and so is the edit.

## Not included

- Issues #270, #271 and #272. A separate session has the first two.
- Changing CI's worker counts.
- Splitting the codebase map.
- A rule about relisting open issues before finishing. It happened once.

## Order

1. Item 2 with item 7, since they edit the same two files.
2. Item 1, which edits `AGENTS.md` and `verification.md` after that.
3. Item 6.

Items 4 and 5 are in other repositories and can go at any time.

## Review

The reviewer kept the aim of six items, changed each of them, and cut item 3. All its changes are applied. Checked before applying:

- Scoped rules did load before the first Read call, so the plan's original claim was wrong.
- `AGENTS.md` has 11 invariants, not 12.
- `git add -f` works for both force-added cases in item 5.
