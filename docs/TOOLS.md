# Tools

| MCP tool                   | QuiverAI endpoint              | What it does                                                  | Costs money? |
| -------------------------- | ------------------------------ | ------------------------------------------------------------- | ------------ |
| `list_models`              | `GET /v1/models`               | Model IDs, operations, sampling support, and current billing. | No           |
| `get_model`                | `GET /v1/models/{model}`       | One model's capabilities and billing.                         | No           |
| `generate_svg`             | `POST /v1/svgs/generations`    | SVGs from text and optional reference images.                 | Yes          |
| `vectorize_svg`            | `POST /v1/svgs/vectorizations` | Turns a URL or base64 image into SVG.                         | Yes          |
| `edit_svg`                 | `POST /v1/svgs/edits`          | Edits inline, remote, or base64 SVG.                          | Yes          |
| `animate_svg`              | `POST /v1/svgs/animations`     | Animates a remote or base64 SVG.                              | Yes          |
| `create_open_response`     | `POST /v1/responses`           | Advanced, stateless Open Responses requests and tool loops.   | Yes          |
| `get_organization_balance` | `GET /v1/organization/balance` | The org's API balance (needs an admin key).                   | No           |

Paid calls bill the organization's prepaid API Platform balance. Check `billing` in `list_models` first.

## Results

The native SVG tools return complete markup in `data[].svg`. Every request is non-streaming, so a tool call returns one final result, not a stream of draft events. Response metadata sits under `_quiver`, which can include the request ID, trace ID, and Test or Production environment.

## Picking a model

Call `list_models` before any paid operation. Seeing a model in the catalog doesn't mean your key can use it: the key has to allow both the model and the operation. Leave out any sampling parameter the model doesn't list in `supported_sampling_parameters`. Arrow 2 Telos, for example, rejects `temperature`, `top_p`, and `presence_penalty`, even if you pass them as null.

## Input formats

Image references take any of these forms:

```json
"https://example.com/reference.png"
```

```json
{ "url": "https://example.com/reference.png" }
```

```json
{ "base64": "<raw-base64-without-data-url-prefix>" }
```

SVG sources take `{ "url": "https://example.com/source.svg" }` or `{ "base64": "..." }`. `edit_svg` also accepts inline `svg` markup and needs exactly one of `svg` or `svg_source`. It rejects anything else before making a paid request.

## Open Responses

`create_open_response` takes a complete request under `request`, forces `stream: false` and `store: false`, and passes QuiverAI's response back unchanged, apart from adding `_quiver` metadata. QuiverAI doesn't execute the function or custom tools you declare. To continue a tool loop, replay the earlier input and output items and add `function_call_output` items in the next request. QuiverAI's [Responses migration guide](https://docs.quiver.ai/developers/guides/migrate-to-responses) explains how.

## Errors

A failed tool returns structured JSON with `status`, `code`, and `message`, plus `request_id`, `param`, and `retry_after` when QuiverAI sends them. API errors come back as tool errors (`isError: true`), never as MCP protocol failures.

## Example requests

- "List my available QuiverAI models and which SVG operations each supports."
- "Vectorize `https://example.com/sketch.png` and return the SVG."
- "Edit this inline SVG to use rounded strokes and a monochrome palette."
- "Animate this base64 SVG with a gentle pulse."
