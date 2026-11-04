import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { QuiverClient } from "../src/client.ts";
import { createQuiverServer } from "../src/server.ts";
import { jsonResponse, TOOL_NAMES } from "./helpers.ts";

type FakeFetch = (input: string, init: RequestInit) => Promise<Response>;
type ToolResult = { isError?: boolean; structuredContent: Record<string, unknown> };

async function withServer(fetchImpl: FakeFetch, run: (client: Client) => Promise<void>): Promise<void> {
  const client = new QuiverClient({ apiKey: "unit-test-key", fetchImpl: fetchImpl as unknown as typeof fetch });
  const server = createQuiverServer({ client });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcpClient = new Client({ name: "test-client", version: "1.0.0" });
  await Promise.all([mcpClient.connect(clientTransport), server.connect(serverTransport)]);
  try {
    await run(mcpClient);
  } finally {
    await Promise.allSettled([mcpClient.close(), server.close()]);
  }
}

async function callTool(client: Client, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  return (await client.callTool({ name, arguments: args })) as unknown as ToolResult;
}

test("MCP server advertises all QuiverAI tools", async () => {
  await withServer(
    async () => jsonResponse({}),
    async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toStrictEqual(TOOL_NAMES);
      const generate = tools.find((tool) => tool.name === "generate_svg");
      expect(generate?.inputSchema.properties?.stream).toBeUndefined();
      expect(generate?.inputSchema.required?.sort()).toStrictEqual(["model", "prompt"]);
    },
  );
});

test("generate_svg calls the native API with streaming disabled", async () => {
  let capturedBody: Record<string, unknown> = {};
  await withServer(
    async (_input, init) => {
      capturedBody = JSON.parse(String(init.body));
      return jsonResponse(
        { id: "resp_123", created: 1, data: [{ mime_type: "image/svg+xml", svg: "<svg />" }] },
        { headers: { "x-request-id": "req_success" } },
      );
    },
    async (client) => {
      const result = await callTool(client, "generate_svg", { model: "arrow-2", prompt: "A blue compass" });
      expect(result.isError).toBeUndefined();
      expect(capturedBody).toMatchObject({ model: "arrow-2", prompt: "A blue compass", stream: false });
      expect(result.structuredContent).toMatchObject({
        data: [{ svg: "<svg />" }],
        _quiver: { request_id: "req_success" },
      });
    },
  );
});

test("edit_svg enforces exactly one source before making a paid request", async () => {
  let requests = 0;
  await withServer(
    async () => {
      requests += 1;
      return jsonResponse({});
    },
    async (client) => {
      for (const args of [
        { model: "arrow-2", prompt: "Make it blue" },
        {
          model: "arrow-2",
          prompt: "Make it blue",
          svg: "<svg />",
          svg_source: { url: "https://example.test/source.svg" },
        },
      ]) {
        const result = await callTool(client, "edit_svg", args);
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ error: { code: "invalid_request" } });
      }
      expect(requests).toBe(0);
    },
  );
});

test("create_open_response forces stateless non-streaming requests", async () => {
  let capturedBody: Record<string, unknown> = {};
  await withServer(
    async (_input, init) => {
      capturedBody = JSON.parse(String(init.body));
      return jsonResponse({ id: "resp_123", status: "completed", output: [] });
    },
    async (client) => {
      const result = await callTool(client, "create_open_response", {
        request: { model: "arrow-2", input: "Create a compass", stream: true, store: true },
      });
      expect(result.isError).toBeUndefined();
      expect(capturedBody).toMatchObject({ stream: false, store: false, input: "Create a compass" });
    },
  );
});

test("MCP tools return structured API errors without protocol failures", async () => {
  await withServer(
    async () =>
      jsonResponse(
        { status: 402, code: "insufficient_credits", message: "Add funds", request_id: "req_funding" },
        { status: 402 },
      ),
    async (client) => {
      const result = await callTool(client, "list_models", {});
      expect(result.isError).toBe(true);
      expect(result.structuredContent.error).toStrictEqual({
        status: 402,
        code: "insufficient_credits",
        message: "Add funds",
        request_id: "req_funding",
      });
    },
  );
});
