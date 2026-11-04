import { expect, test } from "bun:test";
import { QuiverApiError, QuiverClient } from "../src/client.ts";
import { jsonResponse, rejection } from "./helpers.ts";

type Captured = { input: string; init: RequestInit & { headers: Record<string, string> } };

function capturingClient(response: () => Response, options: { baseUrl?: string } = {}) {
  const captured: Captured[] = [];
  const client = new QuiverClient({
    apiKey: "test-secret",
    ...options,
    fetchImpl: (async (input: string, init: Captured["init"]) => {
      captured.push({ input, init });
      return response();
    }) as unknown as typeof fetch,
  });
  return { client, captured };
}

test("client sends bearer authentication and returns response metadata", async () => {
  const { client, captured } = capturingClient(() =>
    jsonResponse(
      { object: "list", data: [] },
      { headers: { "x-request-id": "req_123", "x-trace-id": "trace_123", "x-quiverai-environment": "test" } },
    ),
  );

  const result = await client.listModels();
  const [{ input, init }] = captured as [Captured];
  expect(input).toBe("https://api.quiver.ai/v1/models");
  expect(init.method).toBe("GET");
  expect(init.headers.Authorization).toBe("Bearer test-secret");
  expect(init.redirect).toBe("error");
  expect(init.body).toBeUndefined();
  expect(result.data).toStrictEqual({ object: "list", data: [] });
  expect(result.metadata).toStrictEqual({ request_id: "req_123", trace_id: "trace_123", environment: "test" });
});

test("client URL-encodes model IDs and sends JSON request bodies", async () => {
  const { client, captured } = capturingClient(() => jsonResponse({ id: "resp_123", data: [] }), {
    baseUrl: "https://example.test/v1/",
  });

  await client.getModel("arrow 2/preview");
  expect(captured[0]?.input).toBe("https://example.test/v1/models/arrow%202%2Fpreview");

  const body = { model: "arrow-2", prompt: "A compass", stream: false };
  await client.generateSvg(body);
  expect(captured[1]?.input).toBe("https://example.test/v1/svgs/generations");
  expect(captured[1]?.init.headers["Content-Type"]).toBe("application/json");
  expect(JSON.parse(String(captured[1]?.init.body))).toStrictEqual(body);
});

test("client exposes structured API errors and redacts the key", async () => {
  const { client } = capturingClient(() =>
    jsonResponse(
      { status: 401, code: "invalid_api_key", message: "Do not echo test-secret", request_id: "req_error" },
      { status: 401 },
    ),
  );

  const error = await rejection(client.listModels());
  expect(error).toBeInstanceOf(QuiverApiError);
  expect((error as QuiverApiError).details).toStrictEqual({
    status: 401,
    code: "invalid_api_key",
    message: "Do not echo [REDACTED]",
    request_id: "req_error",
  });
  expect(JSON.stringify(error)).not.toContain("test-secret");
});

test("client includes Retry-After in rate-limit errors", async () => {
  const { client } = capturingClient(() =>
    jsonResponse(
      { status: 429, code: "rate_limit_exceeded", message: "Slow down" },
      { status: 429, headers: { "x-request-id": "req_rate", "retry-after": "12" } },
    ),
  );

  const error = await rejection(client.listModels());
  expect(error).toBeInstanceOf(QuiverApiError);
  expect((error as QuiverApiError).details.retry_after).toBe(12);
  expect((error as QuiverApiError).details.request_id).toBe("req_rate");
});

test("client rejects invalid successful responses", async () => {
  const { client } = capturingClient(() => new Response("not-json", { status: 200 }));

  const error = await rejection(client.listModels());
  expect(error).toBeInstanceOf(QuiverApiError);
  expect((error as QuiverApiError).details.code).toBe("invalid_response");
});
