# Setup

## What you need

- [Bun](https://bun.sh) 1.4 or newer (`curl -fsSL https://bun.sh/install | bash`, or `brew install oven-sh/bun/bun`).
- A QuiverAI API Platform project key with `catalog_read`, plus whichever models and operations you plan to use.
- `QUIVERAI_API_KEY` exported in the environment that launches your MCP client.

Don't put the real key in this repo or in a committed MCP config.

## Install and check

```sh
bun install --frozen-lockfile
bun run check
```

Then check the key against the free model catalog. It doesn't run any generation:

```sh
# zsh loads ~/.zshenv even when this process didn't inherit the variable
zsh -lc 'bun run check:api'
```

If your terminal already has the variable, `bun run check:api` works on its own. `bun start` runs the server by hand.

All MCP traffic goes over stdio. Diagnostics go to stderr, never into the MCP stdout stream.

## MCP client setup

Bun runs `src/index.ts` directly, so you don't need a build step. Point your client at the absolute path of this checkout. `bun link` also puts a `fletch` command in `~/.bun/bin`, if you'd rather use that.

### macOS: load the key from `~/.zshenv`

Desktop MCP clients often don't inherit your shell environment. This launches fletch through zsh so `~/.zshenv` gets loaded. Don't add an `env` block with the secret.

```json
{
  "mcpServers": {
    "fletch": {
      "command": "/bin/zsh",
      "args": ["-lc", "exec \"$HOME/.bun/bin/bun\" /absolute/path/to/fletch/src/index.ts"]
    }
  }
}
```

`$HOME/.bun/bin/bun` is where the Bun installer puts it. Installed Bun with Homebrew? Use the path from `which bun` instead. A login zsh doesn't read `~/.zshrc`, so a plain `bun` might not be on its PATH.

After saving, restart or reconnect the server in your client. No `/mcp` login or OAuth needed.

### Clients that already inherit `QUIVERAI_API_KEY`

```json
{
  "mcpServers": {
    "fletch": {
      "command": "bun",
      "args": ["/absolute/path/to/fletch/src/index.ts"]
    }
  }
}
```

Config locations vary. Cursor and Claude Desktop use this `mcpServers` shape. VS Code uses a top-level `servers` object and needs `"type": "stdio"` on the entry.

## Configuration

| Variable                 | Required | Default                       | Description                                                                        |
| ------------------------ | -------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| `QUIVERAI_API_KEY`       | Yes      | —                             | Project API key for catalog and inference endpoints.                               |
| `QUIVERAI_ADMIN_API_KEY` | No       | Falls back to the project key | Organization admin key with `billing_read` or `*`, for `get_organization_balance`. |
| `QUIVERAI_BASE_URL`      | No       | `https://api.quiver.ai/v1`    | API base URL, mostly for testing.                                                  |
| `QUIVERAI_TIMEOUT_MS`    | No       | `300000`                      | Request timeout in ms, a positive integer (five minutes by default).               |

Admin keys can't run inference, and a project key's `*` scope doesn't include organization permissions. Keep the two separate.

## Keys and safety

- The key stays in process memory and only goes into the `Authorization: Bearer ...` header. It's never logged, written to a file, or returned in tool results, and error messages get redacted just in case.
- Cross-origin redirects are rejected, so your credentials never get forwarded to another host.
- Test keys (`sk_test_...`) use QuiverAI's free sandbox. Those responses carry `x-quiverai-environment: test`, and the SVGs they return include QuiverAI's sandbox markers.

## References

- [QuiverAI API introduction and authentication](https://docs.quiver.ai/api-reference/introduction)
- [QuiverAI OpenAPI specification](https://api.quiver.ai/v1/openapi.json)
- [QuiverAI models](https://docs.quiver.ai/developers/models)
- [Sandbox and Test keys](https://docs.quiver.ai/developers/guides/sandbox-and-test-keys)
