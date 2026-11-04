import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { QuiverClient } from "../dist/client.js";
import { createQuiverServer } from "../dist/server.js";

function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

async function withServer(fetchImpl, run) {
  const client = new QuiverClient({ apiKey: "unit-test-key", fetchImpl });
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

test("MCP server advertises all QuiverAI tools", async () => {
  await withServer(
    async () => jsonResponse({}),
    async (client) => {
      const result = await client.listTools();
      assert.deepEqual(
        result.tools.map((tool) => tool.name).sort(),
        [
          "animate_svg",
          "create_open_response",
          "edit_svg",
          "generate_svg",
          "get_model",
          "get_organization_balance",
          "list_models",
          "vectorize_svg",
        ],
      );
      const generate = result.tools.find((tool) => tool.name === "generate_svg");
      assert.equal(generate.inputSchema.properties.stream, undefined);
      assert.deepEqual(generate.inputSchema.required.sort(), ["model", "prompt"]);
    },
  );
});

test("generate_svg calls the native API with streaming disabled", async () => {
  let capturedBody;
  await withServer(
    async (_input, init) => {
      capturedBody = JSON.parse(init.body);
      return jsonResponse(
        {
          id: "resp_123",
          created: 1,
          data: [{ mime_type: "image/svg+xml", svg: "<svg />" }],
        },
        { headers: { "x-request-id": "req_success" } },
      );
    },
    async (client) => {
      const result = await client.callTool({
        name: "generate_svg",
        arguments: { model: "arrow-2", prompt: "A blue compass" },
      });
      assert.equal(result.isError, undefined);
      assert.equal(capturedBody.model, "arrow-2");
      assert.equal(capturedBody.prompt, "A blue compass");
      assert.equal(capturedBody.stream, false);
      assert.equal(result.structuredContent.data[0].svg, "<svg />");
      assert.equal(result.structuredContent._quiver.request_id, "req_success");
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
        const result = await client.callTool({ name: "edit_svg", arguments: args });
        assert.equal(result.isError, true);
        assert.equal(result.structuredContent.error.code, "invalid_request");
      }
      assert.equal(requests, 0);
    },
  );
});

test("create_open_response forces stateless non-streaming requests", async () => {
  let capturedBody;
  await withServer(
    async (_input, init) => {
      capturedBody = JSON.parse(init.body);
      return jsonResponse({ id: "resp_123", status: "completed", output: [] });
    },
    async (client) => {
      const result = await client.callTool({
        name: "create_open_response",
        arguments: {
          request: {
            model: "arrow-2",
            input: "Create a compass",
            stream: true,
            store: true,
          },
        },
      });
      assert.equal(result.isError, undefined);
      assert.equal(capturedBody.stream, false);
      assert.equal(capturedBody.store, false);
      assert.equal(capturedBody.input, "Create a compass");
    },
  );
});

test("MCP tools return structured API errors without protocol failures", async () => {
  await withServer(
    async () =>
      jsonResponse(
        {
          status: 402,
          code: "insufficient_credits",
          message: "Add funds",
          request_id: "req_funding",
        },
        { status: 402 },
      ),
    async (client) => {
      const result = await client.callTool({ name: "list_models", arguments: {} });
      assert.equal(result.isError, true);
      assert.deepEqual(result.structuredContent.error, {
        status: 402,
        code: "insufficient_credits",
        message: "Add funds",
        request_id: "req_funding",
      });
    },
  );
});
