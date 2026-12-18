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

For images and SVGs, use an HTTP or HTTPS URL or raw base64 with standard padding. Remove any `data:…;base64,` prefix. fletch checks these formats before sending the request.

Image references accept three forms.

```json
"https://example.com/reference.png"
```

```json
{ "url": "https://example.com/reference.png" }
```

```json
{ "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" }
```

SVG sources take `{ "url": "https://example.com/source.svg" }` or `{ "base64": "PHN2Zy8+" }`. `edit_svg` also accepts inline `svg` markup and needs exactly one of `svg` or `svg_source`. It rejects anything else before making a paid request.

## Open Responses

`create_open_response` takes a complete request under `request`. It requires a nonblank `request.model`, forces `stream: false` and `store: false`, and forwards other request fields, including custom tools.

QuiverAI doesn't execute the function or custom tools you declare. To continue a tool loop, replay the earlier input and output items and add `function_call_output` items in the next request. QuiverAI's [Responses migration guide](https://docs.quiver.ai/developers/guides/migrate-to-responses) explains how.

## Errors

Inputs that fail local validation return a tool error (`isError: true`) before fletch calls QuiverAI. API errors include a structured `error` object with `status`, `code`, and `message`, plus `request_id`, `param`, and `retry_after` when available.

Transport failures use `request_timeout`, `request_cancelled`, or `network_error`, including interruptions while reading the response body. A paid operation may have reached QuiverAI even if the response was lost. fletch never retries it automatically.

## Example requests

- "List my available QuiverAI models and which SVG operations each supports."
- "Vectorize `https://example.com/sketch.png` and return the SVG."
- "Edit this inline SVG to use rounded strokes and a monochrome palette."
- "Animate this base64 SVG with a gentle pulse."
