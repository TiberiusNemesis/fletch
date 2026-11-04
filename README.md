<img src="assets/icon.svg" width="64" height="64" alt="">

# quiver-api-mcp

A local [Model Context Protocol](https://modelcontextprotocol.io/) server for the [QuiverAI API](https://docs.quiver.ai/api-reference/introduction). It authenticates with `QUIVERAI_API_KEY` using bearer authentication—no browser login, OAuth flow, or QuiverAI App session.

This is different from QuiverAI's hosted App MCP server. This server calls the API Platform directly, and paid operations use the organization's **prepaid API balance**, not App subscription usage.

## Tools

| MCP tool | QuiverAI endpoint | Purpose |
| --- | --- | --- |
| `list_models` | `GET /v1/models` | Discover model IDs, operations, sampling support, and current billing. |
| `get_model` | `GET /v1/models/{model}` | Read one model's capabilities and billing. |
| `generate_svg` | `POST /v1/svgs/generations` | Generate SVGs from text and optional references. |
| `vectorize_svg` | `POST /v1/svgs/vectorizations` | Convert a URL or base64 image into SVG. |
| `edit_svg` | `POST /v1/svgs/edits` | Edit inline, remote, or base64 SVG artwork. |
| `animate_svg` | `POST /v1/svgs/animations` | Animate a remote or base64 SVG. |
| `create_open_response` | `POST /v1/responses` | Advanced, stateless Open Responses requests and tool loops. |
| `get_organization_balance` | `GET /v1/organization/balance` | Read the API balance with an organization admin key. |

Native SVG calls return complete markup in `data[].svg`. Requests are deliberately non-streaming so an MCP call returns one authoritative final result rather than draft events. Response metadata is included under `_quiver`; it can contain the request ID, trace ID, and Test/Production environment.

## Requirements

- Node.js 22 or later
- A QuiverAI API Platform project key with `catalog_read` and the operations/models you intend to use
- `QUIVERAI_API_KEY` exported in the environment that launches the MCP client/server

Your existing `~/.zshenv` entry is enough when the server is launched through `zsh`. **Do not put the real key in this repository or paste it into a committed MCP configuration.**

## Install and verify

```bash
npm install
npm run build
npm test
```

Check the key against the free model-catalog endpoint (no generation request is made):

```bash
# zsh loads ~/.zshenv even when this process did not inherit its variables
zsh -lc 'npm run check:api'
```

For a normal terminal that already inherits the variable:

```bash
npm run check:api
npm start
```

All MCP traffic uses stdio. Diagnostics go to stderr, never into the MCP stdout stream.

## MCP client setup

First build the server with `npm run build`. Then register the absolute path to `dist/index.js` with your MCP client.

### macOS: load the existing key from `~/.zshenv`

This works even when a desktop MCP client does not inherit your shell environment. Replace `/absolute/path/to/quiver-api-mcp` with this checkout's actual path; do not add an `env` block containing the secret.

```json
{
  "mcpServers": {
    "quiver-api": {
      "command": "/bin/zsh",
      "args": [
        "-lc",
        "node /absolute/path/to/quiver-api-mcp/dist/index.js"
      ]
    }
  }
}
```

For this checkout, the command string is:

```text
node /Users/hiddenwater/.t3/projects/quiver-api-mcp/dist/index.js
```

After saving the client configuration, restart/reconnect that MCP server. No `/mcp` login or OAuth authorization is needed.

### Clients that already inherit `QUIVERAI_API_KEY`

Use Node directly:

```json
{
  "mcpServers": {
    "quiver-api": {
      "command": "node",
      "args": ["/absolute/path/to/quiver-api-mcp/dist/index.js"]
    }
  }
}
```

Client configuration locations vary. For example, Cursor uses `mcpServers` in its MCP JSON configuration; Claude Desktop uses the same shape in its desktop configuration. VS Code uses a top-level `servers` object and requires `"type": "stdio"` on the server entry.

## Example agent requests

- “List my available QuiverAI models and which SVG operations each supports.”
- “Use `generate_svg` with `arrow-2` to create a minimal blue compass icon.”
- “Vectorize `https://example.com/sketch.png` and return the SVG.”
- “Edit this inline SVG to use rounded strokes and a monochrome palette.”
- “Animate this base64 SVG with a gentle pulse.”

Call `list_models` before a paid operation. A model's presence in the catalog does not itself grant key access; the key must authorize both the model and requested operation. Omit sampling parameters absent from `supported_sampling_parameters`—in particular, Arrow 2 Telos rejects `temperature`, `top_p`, and `presence_penalty`, even when they are null.

### Input formats

Image references accept any documented form:

```json
"https://example.com/reference.png"
```

```json
{ "url": "https://example.com/reference.png" }
```

```json
{ "base64": "<raw-base64-without-data-url-prefix>" }
```

SVG sources for remote/base64 operations use `{ "url": "https://example.com/source.svg" }` or `{ "base64": "..." }`. `edit_svg` alternatively accepts inline `svg` markup and requires exactly one of `svg` or `svg_source`.

### Open Responses

`create_open_response` accepts a complete request under `request`, forces `stream: false` and `store: false`, and returns QuiverAI's response unchanged apart from `_quiver` metadata. QuiverAI does not execute declared function/custom tools. To continue a tool loop, replay the relevant previous input/output items and append `function_call_output` items in the next request, as described in QuiverAI's [Responses migration guide](https://docs.quiver.ai/developers/guides/migrate-to-responses).

## Configuration

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `QUIVERAI_API_KEY` | Yes | — | Project API key for catalog and inference endpoints. |
| `QUIVERAI_ADMIN_API_KEY` | No | Falls back to project key | Organization admin key with `billing_read` or `*` for `get_organization_balance`. |
| `QUIVERAI_BASE_URL` | No | `https://api.quiver.ai/v1` | API base URL, primarily for testing. |
| `QUIVERAI_TIMEOUT_MS` | No | `300000` | Positive integer request timeout (five minutes by default). |

Admin keys cannot run inference, and a project key's `*` scope does not include organization permissions. Keep the two roles separate.

## Errors, billing, and safety

- Tool failures return structured JSON with `status`, `code`, `message`, and, when available, `request_id`, `param`, and `retry_after`.
- Generation, vectorization, editing, animation, and Responses calls can cost money. Check `billing` in `list_models` before calling them.
- Test keys (`sk_test_...`) use QuiverAI's no-cost sandbox. Responses carry `x-quiverai-environment: test`; generated SVGs also contain QuiverAI's sandbox markers.
- The key remains in process memory and is used only in the `Authorization: Bearer ...` header. It is not logged, written to a file, or included in tool results. Error messages are redacted defensively.
- Remote cross-origin redirects are rejected so credentials are not forwarded to another host.

## Development

```bash
npm run typecheck
npm test
```

Tests use mocked HTTP responses and an in-memory MCP transport; they never require the real key or make billable requests. `npm run check:api` is the only included command that contacts the live API, and it only reads the model catalog.

Implementation references:

- [QuiverAI API introduction and authentication](https://docs.quiver.ai/api-reference/introduction)
- [QuiverAI OpenAPI specification](https://api.quiver.ai/v1/openapi.json)
- [QuiverAI models](https://docs.quiver.ai/developers/models)
- [Sandbox and Test keys](https://docs.quiver.ai/developers/guides/sandbox-and-test-keys)
