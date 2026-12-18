import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Server } from "bun";
import pkg from "../package.json";
import { jsonResponse, TOOL_NAMES } from "./helpers.ts";

const entry = new URL("../src/index.ts", import.meta.url).pathname;
let fakeApi: Server<undefined>;
const seen: { path: string; auth: string | null }[] = [];

beforeAll(() => {
  fakeApi = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const path = new URL(request.url).pathname;
      seen.push({ path, auth: request.headers.get("authorization") });
      if (path === "/v1/organization/balance") return jsonResponse({ balance: 42 });
      return jsonResponse({ object: "list", data: [{ id: "arrow-2" }] });
    },
  });
});

afterAll(() => fakeApi.stop(true));

function serverEnv(overrides: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "" };
  if (process.env.HOME) env.HOME = process.env.HOME;
  return { ...env, ...overrides };
}

test("the server speaks MCP over stdio under Bun", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    env: serverEnv({
      QUIVERAI_API_KEY: "stdio-test-key",
      QUIVERAI_ADMIN_API_KEY: "stdio-admin-test-key",
      QUIVERAI_BASE_URL: `${fakeApi.url.origin}/v1`,
    }),
    stderr: "pipe",
  });
  const client = new Client({ name: "stdio-test", version: "1.0.0" });
  await client.connect(transport);
  try {
    expect(client.getServerVersion()).toMatchObject({ name: "fletch", version: pkg.version });
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toStrictEqual(TOOL_NAMES);

    const result = await client.callTool({ name: "list_models", arguments: {} });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ data: [{ id: "arrow-2" }] });
    const balance = await client.callTool({ name: "get_organization_balance", arguments: {} });
    expect(balance.structuredContent).toMatchObject({ balance: 42 });
    expect(seen).toEqual([
      { path: "/v1/models", auth: "Bearer stdio-test-key" },
      { path: "/v1/organization/balance", auth: "Bearer stdio-admin-test-key" },
    ]);
  } finally {
    await client.close();
  }
});

test("the server exits 1 with a clear message when the key is missing", async () => {
  const proc = Bun.spawn([process.execPath, entry], {
    env: serverEnv({}),
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await proc.exited).toBe(1);
  expect(await new Response(proc.stdout).text()).toBe("");
  expect(await new Response(proc.stderr).text()).toContain("QUIVERAI_API_KEY is not set");
});
