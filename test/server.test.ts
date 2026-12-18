import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { QuiverClient } from "../src/client.ts";
import { createQuiverServer } from "../src/server.ts";
import { jsonResponse, TOOL_NAMES } from "./helpers.ts";

type FakeFetch = (input: string, init: RequestInit) => Promise<Response>;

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

function callTool(client: Client, name: string, args: Record<string, unknown>) {
  return client.callTool({ name, arguments: args });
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
      const responses = tools.find((tool) => tool.name === "create_open_response");
      expect(responses?.inputSchema.properties?.request).toMatchObject({ required: ["model"] });
    },
  );
});

for (const [name, args, path] of [
  ["get_model", { model: "arrow-2" }, "models/arrow-2"],
  ["get_organization_balance", {}, "organization/balance"],
] as const) {
  test(`${name} uses the project key when no admin key is configured`, async () => {
    const requests: unknown[] = [];
    await withServer(
      async (url, init) => {
        requests.push({ url, method: init.method, auth: new Headers(init.headers).get("authorization") });
        return jsonResponse({});
      },
      async (client) => {
        const result = await callTool(client, name, args);
        expect(result.isError).toBeUndefined();
        expect(requests).toEqual([
          { url: `https://api.quiver.ai/v1/${path}`, method: "GET", auth: "Bearer unit-test-key" },
        ]);
      },
    );
  });
}

for (const [name, endpoint, input] of [
  ["generate_svg", "generations", { prompt: "A blue compass", references: [{ url: "https://example.test/icon.png" }] }],
  ["vectorize_svg", "vectorizations", { image: "https://example.test/sketch.png", auto_crop: true }],
  ["edit_svg", "edits", { svg: "<svg/>", prompt: "Make it blue", reference_images: [{ base64: "YWJj" }] }],
  ["edit_svg", "edits", { svg_source: { url: "http://example.test/icon.svg" }, prompt: "Make it blue" }],
  ["animate_svg", "animations", { svg_source: { base64: "PHN2Zy8+" }, prompt: "Pulse" }],
] as const) {
  test(`${name} forwards ${Object.keys(input)[0]} to /svgs/${endpoint} without streaming`, async () => {
    const requests: unknown[] = [];
    const args = { model: "arrow-2", ...input };
    await withServer(
      async (url, init) => {
        requests.push({ url, method: init.method, body: JSON.parse(String(init.body)) });
        return jsonResponse(
          { data: [{ mime_type: "image/svg+xml", svg: "<svg/>" }] },
          { headers: { "x-request-id": "req_success" } },
        );
      },
      async (client) => {
        const result = await callTool(client, name, args);
        expect(result.isError).toBeUndefined();
        expect(result.structuredContent).toMatchObject({
          data: [{ svg: "<svg/>" }],
          _quiver: { request_id: "req_success" },
        });
        expect(requests).toEqual([
          { url: `https://api.quiver.ai/v1/svgs/${endpoint}`, method: "POST", body: { ...args, stream: false } },
        ]);
      },
    );
  });
}

test("invalid references and missing models fail before any HTTP request", async () => {
  const model = "arrow-2";
  let requests = 0;
  await withServer(
    async () => {
      requests += 1;
      return jsonResponse({});
    },
    async (client) => {
      for (const [name, args, field] of [
        ["vectorize_svg", { model, image: "ftp://example.test/photo.png" }, "image"],
        [
          "generate_svg",
          { model, prompt: "Draw", references: [{ url: "ftp://example.test/photo.png" }] },
          "references",
        ],
        ["animate_svg", { model, svg_source: { url: "file:///icon.svg" } }, "svg_source"],
        ["vectorize_svg", { model, image: { base64: "data:image/png;base64,YWJj" } }, "image"],
        [
          "edit_svg",
          { model, prompt: "Fade", svg_source: { base64: "data:image/svg+xml;base64,PHN2Zy8+" } },
          "svg_source",
        ],
        ["create_open_response", { request: { input: "Draw" } }, "model"],
        ["create_open_response", { request: { model: "  " } }, "model"],
      ] as const) {
        const result = await callTool(client, name, args);
        expect(result.isError).toBe(true);
        expect(JSON.stringify(result.content)).toContain(field);
      }
      expect(requests).toBe(0);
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
      const request = { model: "arrow-2", input: "Create a compass", tools: [], stream: true, store: true };
      const result = await callTool(client, "create_open_response", { request });
      expect(result.isError).toBeUndefined();
      expect(capturedBody).toEqual({ ...request, stream: false, store: false });
    },
  );
});

test("tool results redact echoed credentials from text, structured data, and metadata", async () => {
  await withServer(
    async () =>
      jsonResponse(
        { code: "invalid_api_key", message: "Rejected unit-test-key", param: "unit-test-key" },
        { status: 401, headers: { "x-request-id": "unit-test-key" } },
      ),
    async (client) => {
      const result = await callTool(client, "list_models", {});
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: { message: "Rejected [REDACTED]", param: "[REDACTED]", request_id: "[REDACTED]" },
      });
      expect(JSON.stringify(result.content)).toContain("Rejected [REDACTED]");
      expect(JSON.stringify(result)).not.toContain("unit-test-key");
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
      expect(result.structuredContent).toStrictEqual({
        error: { status: 402, code: "insufficient_credits", message: "Add funds", request_id: "req_funding" },
      });
    },
  );
});
