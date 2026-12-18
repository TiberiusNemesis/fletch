import { expect, test } from "bun:test";
import { QuiverApiError, QuiverClient } from "../src/client.ts";
import { jsonResponse, rejection } from "./helpers.ts";

type Captured = { input: string; init: RequestInit & { headers: Record<string, string> } };

function capturingClient(
  response: (init: Captured["init"]) => Response,
  options: { baseUrl?: string; timeoutMs?: number } = {},
) {
  const captured: Captured[] = [];
  const client = new QuiverClient({
    apiKey: "test-secret",
    ...options,
    fetchImpl: (async (input: string, init: Captured["init"]) => {
      captured.push({ input, init });
      return response(init);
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

test("client redacts nested fields and headers on successful responses", async () => {
  const { client } = capturingClient(() =>
    jsonResponse(
      { data: [{ id: "arrow-2", note: "Echo test-secret", "test-secret": "sensitive field" }] },
      { headers: { "x-trace-id": "test-secret" } },
    ),
  );
  expect(await client.listModels()).toEqual({
    data: { data: [{ id: "arrow-2", note: "Echo [REDACTED]" }] },
    metadata: { trace_id: "[REDACTED]" },
  });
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

test("client reports a dropped response body without retrying a paid request", async () => {
  const { client, captured } = capturingClient(() => {
    const response = jsonResponse({});
    response.text = async () => {
      throw new Error("Disconnected test-secret");
    };
    return response;
  });
  const error = await rejection(client.generateSvg({ model: "arrow-2", prompt: "A compass" }));
  expect(error).toBeInstanceOf(QuiverApiError);
  expect(error).toMatchObject({ details: { code: "network_error" } });
  expect(JSON.stringify(error)).not.toContain("test-secret");
  expect(captured).toHaveLength(1);
});

for (const code of ["request_timeout", "request_cancelled"]) {
  test(`client preserves ${code} while reading the response body`, async () => {
    const controller = new AbortController();
    const { client } = capturingClient(
      ({ signal }) => {
        const response = jsonResponse({});
        response.text = () =>
          new Promise<string>((_, reject) => {
            if (!signal) throw new Error("Missing abort signal");
            signal.throwIfAborted();
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
            if (code === "request_cancelled") controller.abort();
          });
        return response;
      },
      { timeoutMs: code === "request_timeout" ? 10 : 1000 },
    );
    const error = await rejection(client.listModels(controller.signal));
    expect(error).toBeInstanceOf(QuiverApiError);
    expect(error).toMatchObject({ details: { code } });
  });
}
