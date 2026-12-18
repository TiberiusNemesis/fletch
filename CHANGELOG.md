# Release notes

## 0.1.0

fletch connects a local MCP client to the QuiverAI API over stdio. It runs directly from TypeScript with Bun 1.4 or newer.

- Use `list_models` and `get_model` to check capabilities and prices for free. `get_organization_balance` reads the balance with an admin key.
- `generate_svg`, `vectorize_svg`, `edit_svg`, `animate_svg`, and `create_open_response` can spend prepaid API credits. The four SVG tools return complete markup in `data[].svg`.
- fletch checks image and SVG references for HTTP(S) URLs or raw base64 before sending a request. Open Responses requests require a model.
- Cancelled requests, timeouts, and network failures have distinct error codes, including when the response stops partway through. fletch never retries paid operations automatically.

See [setup](docs/SETUP.md) for client configuration and the [tool reference](docs/TOOLS.md) for inputs, results, and billing.
