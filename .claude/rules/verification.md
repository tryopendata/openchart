---
paths:
  - "**/*"
---

# Verification

Always verify:
- Tests pass (`bun run test`)
- Linting passes (`bun run lint`)
- Types check (`bun run typecheck`)
- Build succeeds (`bun run build`)

Before merging a branch to main, also run what CI runs beyond that gate, or main goes red after the merge (it did after the playground and flow-lines merges):
- `bun run check:tree-shaking` (bundle budgets and bare-import residue; a new feature usually needs a budget raised on purpose, and module constants must be literals, not expressions, or they survive a bare import)
- `bun run check:generated`, `bun run check:boundaries`, `bun run check:library-bundle`, `bun run test:static` and `bun run test:scripts`
- `cd site && make lint && make check && make test && make build` (`make check` type-checks site tests, which `make build` doesn't)
