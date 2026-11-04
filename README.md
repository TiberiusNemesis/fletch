<p align="center"><img src=".github/assets/banner.svg" alt="fletch" width="100%"></p>

# fletch

A local MCP server that lets your agents call the [QuiverAI API](https://docs.quiver.ai/api-reference/introduction) to generate, vectorize, edit, and animate SVGs.

- **For humans:** [setup](docs/SETUP.md) and [tools](docs/TOOLS.md)
- **For agents:** [`AGENTS.md`](AGENTS.md)

Heads up: this isn't QuiverAI's hosted App MCP. fletch talks to the API Platform with your `QUIVERAI_API_KEY`, so paid calls come out of your org's **prepaid API balance**, not your App subscription.

## Install

You need [Bun](https://bun.sh) 1.4 or newer and a QuiverAI API key in `QUIVERAI_API_KEY`.

```sh
git clone git@github.com:TiberiusNemesis/fletch.git
cd fletch
bun install
```

## Hook it up to your MCP client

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

On macOS, desktop clients usually don't see your shell's env vars. [SETUP.md](docs/SETUP.md#macos-load-the-key-from-zshenv) has the zsh version that loads the key for you. Never put the key in the config.

## Use it

Ask your agent something like: "List my QuiverAI models, then use `generate_svg` with `arrow-2` to make a minimal blue compass icon."
