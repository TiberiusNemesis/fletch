import pkg from "../package.json";

export const DEFAULT_QUIVERAI_BASE_URL = "https://api.quiver.ai/v1";
export const DEFAULT_TIMEOUT_MS = 300_000;

export interface QuiverResponseMetadata {
  request_id?: string;
  trace_id?: string;
  environment?: string;
}

export interface QuiverSuccess<T = unknown> {
  data: T;
  metadata: QuiverResponseMetadata;
}

export interface QuiverErrorDetails {
  status?: number;
  code: string;
  message: string;
  request_id?: string;
  param?: string;
  retry_after?: number;
}

export class QuiverApiError extends Error {
  readonly details: QuiverErrorDetails;

  constructor(details: QuiverErrorDetails, options?: ErrorOptions) {
    super(details.message, options);
    this.name = "QuiverApiError";
    this.details = details;
  }

  toJSON(): { error: QuiverErrorDetails } {
    return { error: this.details };
  }
}

export interface QuiverClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

type RequestBody = Record<string, unknown>;

function optionalNumberHeader(headers: Headers, name: string): number | undefined {
  const value = headers.get(name);
  if (value === null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: Record<string, unknown>, key: string): string | undefined {
  return typeof value[key] === "string" ? value[key] : undefined;
}

function numberField(value: Record<string, unknown>, key: string): number | undefined {
  return typeof value[key] === "number" ? value[key] : undefined;
}

export class QuiverClient {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: QuiverClientOptions) {
    if (!options.apiKey.trim()) {
      throw new Error("QUIVERAI_API_KEY must not be empty.");
    }

    const baseUrl = options.baseUrl ?? DEFAULT_QUIVERAI_BASE_URL;
    const parsedBaseUrl = new URL(baseUrl);
    if (!["https:", "http:"].includes(parsedBaseUrl.protocol)) {
      throw new Error("QUIVERAI_BASE_URL must use HTTP or HTTPS.");
    }
    if (parsedBaseUrl.username || parsedBaseUrl.password || parsedBaseUrl.search || parsedBaseUrl.hash) {
      throw new Error("QUIVERAI_BASE_URL must not contain credentials, a query, or a fragment.");
    }

    this.#apiKey = options.apiKey;
    this.#baseUrl = baseUrl.replace(/\/+$/, "");
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!Number.isSafeInteger(this.#timeoutMs) || this.#timeoutMs <= 0) {
      throw new Error("QUIVERAI_TIMEOUT_MS must be a positive integer.");
    }
    this.#fetch = options.fetchImpl ?? globalThis.fetch;
  }

  listModels(signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/models", { method: "GET", signal });
  }

  getModel(model: string, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request(`/models/${encodeURIComponent(model)}`, { method: "GET", signal });
  }

  getOrganizationBalance(signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/organization/balance", { method: "GET", signal });
  }

  generateSvg(body: RequestBody, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/svgs/generations", { method: "POST", body, signal });
  }

  vectorizeSvg(body: RequestBody, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/svgs/vectorizations", { method: "POST", body, signal });
  }

  editSvg(body: RequestBody, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/svgs/edits", { method: "POST", body, signal });
  }

  animateSvg(body: RequestBody, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/svgs/animations", { method: "POST", body, signal });
  }

  createOpenResponse(body: RequestBody, signal?: AbortSignal): Promise<QuiverSuccess> {
    return this.#request("/responses", { method: "POST", body, signal });
  }

  async #request(
    path: string,
    options: { method: "GET" | "POST"; body?: RequestBody; signal?: AbortSignal | undefined },
  ): Promise<QuiverSuccess> {
    const traceId = crypto.randomUUID();
    const timeoutSignal = AbortSignal.timeout(this.#timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

    let response: Response;
    let responseText: string;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method: options.method,
        headers: {
          Authorization: `Bearer ${this.#apiKey}`,
          Accept: "application/json",
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          "User-Agent": `${pkg.name}/${pkg.version}`,
          "x-trace-id": traceId,
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
        redirect: "error",
        signal,
      });
      responseText = await response.text();
    } catch (error) {
      const timedOut = timeoutSignal.aborted && signal.reason === timeoutSignal.reason;
      const cancelled = signal.aborted && !timedOut;
      const message = timedOut
        ? `QuiverAI request timed out after ${this.#timeoutMs} ms.`
        : cancelled
          ? "QuiverAI request was cancelled."
          : `QuiverAI network error: ${error instanceof Error ? error.message : String(error)}`;
      throw new QuiverApiError(
        {
          code: timedOut ? "request_timeout" : cancelled ? "request_cancelled" : "network_error",
          message: this.#redact(message),
        },
        { cause: error },
      );
    }

    let responseBody: unknown;
    if (responseText) {
      try {
        responseBody = JSON.parse(responseText, (key, value: unknown) => {
          if (key.includes(this.#apiKey)) return undefined;
          return typeof value === "string" ? this.#redact(value) : value;
        });
      } catch {
        responseBody = undefined;
      }
    }

    const header = (name: string) => {
      const value = response.headers.get(name);
      return value === null ? undefined : this.#redact(value);
    };
    const requestId =
      (isRecord(responseBody) ? stringField(responseBody, "request_id") : undefined) ?? header("x-request-id");

    if (!response.ok) {
      const envelope = isRecord(responseBody) ? responseBody : {};
      const fallbackMessage = responseText.trim() || response.statusText || "Request failed.";
      const retryAfter = numberField(envelope, "retry_after") ?? optionalNumberHeader(response.headers, "retry-after");
      const param = stringField(envelope, "param");
      const error = new QuiverApiError({
        status: response.status,
        code: stringField(envelope, "code") ?? "http_error",
        message: stringField(envelope, "message") ?? this.#redact(fallbackMessage),
        ...(requestId ? { request_id: requestId } : {}),
        ...(param ? { param } : {}),
        ...(retryAfter !== undefined ? { retry_after: retryAfter } : {}),
      });
      throw error;
    }

    if (responseBody === undefined) {
      throw new QuiverApiError({
        status: response.status,
        code: "invalid_response",
        message: "QuiverAI returned a successful response that was not valid JSON.",
        ...(requestId ? { request_id: requestId } : {}),
      });
    }

    const responseTraceId = header("x-trace-id");
    const environment = header("x-quiverai-environment");
    const metadata: QuiverResponseMetadata = {
      ...(requestId ? { request_id: requestId } : {}),
      ...(responseTraceId ? { trace_id: responseTraceId } : {}),
      ...(environment ? { environment } : {}),
    };

    return { data: responseBody, metadata };
  }

  #redact(value: string): string {
    return value.replaceAll(this.#apiKey, "[REDACTED]");
  }
}
