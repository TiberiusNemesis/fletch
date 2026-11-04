import assert from "node:assert/strict";
import test from "node:test";
import { QuiverApiError, QuiverClient } from "../dist/client.js";

function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

test("client sends bearer authentication and returns response metadata", async () => {
  let captured;
  const client = new QuiverClient({
    apiKey: "test-secret",
    fetchImpl: async (input, init) => {
      captured = { input, init };
      return jsonResponse(
        { object: "list", data: [] },
        {
          headers: {
            "x-request-id": "req_123",
            "x-trace-id": "trace_123",
            "x-quiverai-environment": "test",
          },
        },
      );
    },
  });

  const result = await client.listModels();
  assert.equal(captured.input, "https://api.quiver.ai/v1/models");
  assert.equal(captured.init.method, "GET");
  assert.equal(captured.init.headers.Authorization, "Bearer test-secret");
  assert.equal(captured.init.redirect, "error");
  assert.equal(captured.init.body, undefined);
  assert.deepEqual(result.data, { object: "list", data: [] });
  assert.deepEqual(result.metadata, {
    request_id: "req_123",
    trace_id: "trace_123",
    environment: "test",
  });
});

test("client URL-encodes model IDs and sends JSON request bodies", async () => {
  let captured;
  const client = new QuiverClient({
    apiKey: "test-secret",
    baseUrl: "https://example.test/v1/",
    fetchImpl: async (input, init) => {
      captured = { input, init };
      return jsonResponse({ id: "resp_123", data: [] });
    },
  });

  await client.getModel("arrow 2/preview");
  assert.equal(captured.input, "https://example.test/v1/models/arrow%202%2Fpreview");

  const body = { model: "arrow-2", prompt: "A compass", stream: false };
  await client.generateSvg(body);
  assert.equal(captured.input, "https://example.test/v1/svgs/generations");
  assert.equal(captured.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(captured.init.body), body);
});

test("client exposes structured API errors and redacts the key", async () => {
  const secret = "test-secret";
  const client = new QuiverClient({
    apiKey: secret,
    fetchImpl: async () =>
      jsonResponse(
        {
          status: 401,
          code: "invalid_api_key",
          message: `Do not echo ${secret}`,
          request_id: "req_error",
        },
        { status: 401 },
      ),
  });

  await assert.rejects(
    () => client.listModels(),
    (error) => {
      assert.ok(error instanceof QuiverApiError);
      assert.deepEqual(error.details, {
        status: 401,
        code: "invalid_api_key",
        message: "Do not echo [REDACTED]",
        request_id: "req_error",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
});

test("client includes Retry-After in rate-limit errors", async () => {
  const client = new QuiverClient({
    apiKey: "test-secret",
    fetchImpl: async () =>
      jsonResponse(
        { status: 429, code: "rate_limit_exceeded", message: "Slow down" },
        { status: 429, headers: { "x-request-id": "req_rate", "retry-after": "12" } },
      ),
  });

  await assert.rejects(
    () => client.listModels(),
    (error) => {
      assert.ok(error instanceof QuiverApiError);
      assert.equal(error.details.retry_after, 12);
      assert.equal(error.details.request_id, "req_rate");
      return true;
    },
  );
});

test("client rejects invalid successful responses", async () => {
  const client = new QuiverClient({
    apiKey: "test-secret",
    fetchImpl: async () => new Response("not-json", { status: 200 }),
  });
  await assert.rejects(
    () => client.listModels(),
    (error) => error instanceof QuiverApiError && error.details.code === "invalid_response",
  );
});
