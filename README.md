<p align="center"><img src=".github/assets/banner.svg" alt="fletch — QuiverAI’s API as an MCP server" width="100%"></p>

[![CI](https://github.com/TiberiusNemesis/fletch/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/TiberiusNemesis/fletch/actions/workflows/ci.yml) · [Setup](docs/SETUP.md) · [All eight tools](docs/TOOLS.md) · [Contributing](AGENTS.md) · [Release notes](CHANGELOG.md) · [MIT](LICENSE)

**fletch lets your agent generate, vectorize, edit, and animate SVGs through [QuiverAI](https://docs.quiver.ai/api-reference/introduction).** It runs locally as an MCP server over stdio. Your agent gets the SVG markup back in `data[].svg`, ready to save in your project.

## What a tool call looks like

<img align="right" src="assets/icon.svg" alt="A white arrow pointing northeast on a blue square" width="86">

> Draw a white arrow pointing northeast on a rounded blue square.

Your agent will call `generate_svg` and return something like this [fletch icon](assets/icon.svg).

## Install

Install [Bun](https://bun.sh) 1.4 or newer, then clone and check the project.

```sh
git clone https://github.com/TiberiusNemesis/fletch.git
cd fletch
bun install --frozen-lockfile
bun run check
```

`bun run check` runs lint, type checking, and tests without an API key.

## Connect your agent

fletch uses the QuiverAI API Platform. Paid calls use your organization's prepaid API balance, separate from your App subscription.

Set `QUIVERAI_API_KEY` in the environment that launches your MCP client. Keep the key out of your config. If your client inherits that environment and can find Bun, add this entry with the absolute path to your checkout.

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

For macOS desktop clients, VS Code, and optional admin credentials, see the [setup guide](docs/SETUP.md).

Start with a free catalog read.

> List the available QuiverAI models, their SVG operations, and their prices. Stop before generating anything.

When you're ready to spend credits, choose a supported model and ask your agent to generate an SVG. The [tool guide](docs/TOOLS.md) covers inputs, results, and errors.
