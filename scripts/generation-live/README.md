# Live checks for compact chart schemas

These scripts send the requests in `cases.mjs` to a provider, decode each response with
`@opendata-ai/openchart-engine/generation` and compare the plotted values with the expected
ones. They call paid APIs, so CI never runs them. `scripts/__tests__/chart-generation.test.mjs`
checks the same cases offline with responses written by hand.

No live check has been run yet. Until one passes, don't describe a provider or model as tested.

```bash
bun install && bun run build
bun add --no-save @anthropic-ai/sdk openai
ANTHROPIC_API_KEY=... node scripts/generation-live/anthropic.mjs   # claude-opus-5-5
OPENAI_API_KEY=... node scripts/generation-live/openai.mjs         # gpt-6.3-astra
```

`--model <id>` picks another model. Without its key, a script prints that it skipped the check
and exits 0. A failed case makes it exit 1.

Each run writes `results/<provider>-<model>.json` with the provider, model, date, and the schema
size, problems and output of every case. After a run, commit the file and update the provider
table in `docs/generating-specs.md`, for failures too.
