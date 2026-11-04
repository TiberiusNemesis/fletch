#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { QuiverClient, DEFAULT_QUIVERAI_BASE_URL, DEFAULT_TIMEOUT_MS } from "./client.js";
import { createQuiverServer } from "./server.js";

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error(
      `${name} is not set. Export it before starting the server, or launch through zsh so ~/.zshenv is loaded.`,
    );
  }
  return value;
}

function timeoutFromEnvironment(): number {
  const value = process.env.QUIVERAI_TIMEOUT_MS;
  return value ? Number(value) : DEFAULT_TIMEOUT_MS;
}

async function main(): Promise<void> {
  const common = {
    baseUrl: process.env.QUIVERAI_BASE_URL ?? DEFAULT_QUIVERAI_BASE_URL,
    timeoutMs: timeoutFromEnvironment(),
  };
  const client = new QuiverClient({
    apiKey: requiredEnvironment("QUIVERAI_API_KEY"),
    ...common,
  });
  const adminKey = process.env.QUIVERAI_ADMIN_API_KEY;
  const adminClient = adminKey?.trim()
    ? new QuiverClient({ apiKey: adminKey, ...common })
    : undefined;

  const server = createQuiverServer({ client, ...(adminClient ? { adminClient } : {}) });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("QuiverAI API MCP server running on stdio.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
