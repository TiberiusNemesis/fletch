# fletch

A stdio MCP server for the QuiverAI API, authenticated with an API key. Human docs are in `docs/`.

## Commands

```sh
bun install        # Bun is the package manager and runtime, never npm
bun run check      # biome (lint + format) + typecheck + tests, same as CI
bun test           # tests only (bun:test)
bun start          # run the server on stdio (needs QUIVERAI_API_KEY)
bun run check:api  # live, free catalog read; needs a real key, so skip it when there isn't one
```

## Layout

- `src/index.ts`: entry point. Reads env, wires the clients, connects stdio.
- `src/server.ts`: MCP server and tool registrations.
- `src/schemas.ts`: zod input schemas for each tool.
- `src/client.ts`: QuiverAI HTTP client (auth, timeouts, structured errors, key redaction).
- `test/`: `client` and `server` tests use fake fetch and an in-memory transport. `stdio` spawns the real server and points it at a local `Bun.serve` fake.
- `scripts/check-api.ts`: the only code that calls the real API, and only the free catalog.

## Conventions

- Bun runs the TypeScript directly. No build step, no `dist/`. `tsc --noEmit` is just the typecheck.
- Prefer Bun built-ins over new packages. Justify any new dependency in the PR.
- Tests never touch the real API and never need a key. Don't call paid endpoints (generations, vectorizations, edits, animations, responses) from tests or scripts.
- stdout belongs to the MCP protocol. Diagnostics go to stderr.
- The package name and version in `package.json` feed the MCP server info and the User-Agent.
- Comment only a non-obvious why.

## Never

- Never commit API keys, `.env` files, or an MCP config that has a key in it.
- Never log the key or return it in a tool result.
