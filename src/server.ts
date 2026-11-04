import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { QuiverApiError, type QuiverClient, type QuiverResponseMetadata, type QuiverSuccess } from "./client.ts";
import pkg from "../package.json";
import {
  animateSvgSchema,
  createOpenResponseSchema,
  editSvgSchema,
  generateSvgSchema,
  getModelSchema,
  getOrganizationBalanceSchema,
  listModelsSchema,
  vectorizeSvgSchema,
} from "./schemas.ts";

const SERVER_INSTRUCTIONS = `QuiverAI API Platform integration authenticated with an API key, not QuiverAI App OAuth.
Use list_models before selecting a model and check supported_operations, supported_sampling_parameters, and billing.
Generation, vectorization, editing, animation, and Open Responses calls may incur charges against the API Platform prepaid balance.
All requests are non-streaming. Omit sampling parameters that the selected model does not support.
Native SVG responses return complete SVG markup in data[].svg. Test-key responses include environment:test metadata and sandbox-marked SVGs.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function successResult(response: QuiverSuccess): CallToolResult {
  const payload = isRecord(response.data)
    ? { ...response.data, _quiver: response.metadata }
    : { data: response.data, _quiver: response.metadata };
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function errorResult(error: unknown): CallToolResult {
  const payload =
    error instanceof QuiverApiError
      ? error.toJSON()
      : {
          error: {
            code: "internal_error",
            message: error instanceof Error ? error.message : String(error),
          },
        };
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: true,
  };
}

function invalidInputResult(message: string): CallToolResult {
  return errorResult(new QuiverApiError({ status: 400, code: "invalid_request", message }));
}

async function runTool(operation: () => Promise<QuiverSuccess>): Promise<CallToolResult> {
  try {
    return successResult(await operation());
  } catch (error) {
    return errorResult(error);
  }
}

export interface QuiverServerOptions {
  client: QuiverClient;
  adminClient?: QuiverClient;
}

export function createQuiverServer(options: QuiverServerOptions): McpServer {
  const { client } = options;
  const adminClient = options.adminClient ?? client;
  const server = new McpServer(
    { name: pkg.name, version: pkg.version },
    { instructions: SERVER_INSTRUCTIONS },
  );

  server.registerTool(
    "list_models",
    {
      title: "List QuiverAI models",
      description:
        "List models available to the authenticated organization, including supported operations, sampling parameters, and live billing metadata. Free catalog read; call this before choosing a model.",
      inputSchema: listModelsSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (_args, extra) => runTool(() => client.listModels(extra.signal)),
  );

  server.registerTool(
    "get_model",
    {
      title: "Get a QuiverAI model",
      description: "Get capabilities and billing metadata for one model ID. Free catalog read.",
      inputSchema: getModelSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ model }, extra) => runTool(() => client.getModel(model, extra.signal)),
  );

  server.registerTool(
    "generate_svg",
    {
      title: "Generate SVG artwork",
      description:
        "Generate one or more SVGs from a prompt and optional reference images using POST /v1/svgs/generations. This can incur API charges. Returns complete SVG markup in data[].svg.",
      inputSchema: generateSvgSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args, extra) =>
      runTool(() => client.generateSvg({ ...args, stream: false }, extra.signal)),
  );

  server.registerTool(
    "vectorize_svg",
    {
      title: "Vectorize an image",
      description:
        "Convert a URL or base64 image into SVG using POST /v1/svgs/vectorizations. This can incur API charges. Returns complete SVG markup in data[].svg.",
      inputSchema: vectorizeSvgSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args, extra) =>
      runTool(() => client.vectorizeSvg({ ...args, stream: false }, extra.signal)),
  );

  server.registerTool(
    "edit_svg",
    {
      title: "Edit an SVG",
      description:
        "Edit inline SVG markup or a remote/base64 SVG using POST /v1/svgs/edits. Provide exactly one of svg or svg_source. This can incur API charges.",
      inputSchema: editSvgSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args, extra) => {
      if ((args.svg === undefined) === (args.svg_source === undefined)) {
        return invalidInputResult("Provide exactly one of svg or svg_source.");
      }
      return runTool(() => client.editSvg({ ...args, stream: false }, extra.signal));
    },
  );

  server.registerTool(
    "animate_svg",
    {
      title: "Animate an SVG",
      description:
        "Animate a remote or base64 SVG using POST /v1/svgs/animations. This can incur API charges. Returns animated SVG markup in data[].svg.",
      inputSchema: animateSvgSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args, extra) =>
      runTool(() => client.animateSvg({ ...args, stream: false }, extra.signal)),
  );

  server.registerTool(
    "create_open_response",
    {
      title: "Create an Open Responses request",
      description:
        "Advanced stateless access to POST /v1/responses. Accepts a complete Open Responses request object, including tools. QuiverAI does not execute your function/custom tools: handle returned calls and replay prior items plus tool outputs in a subsequent request. This can incur API charges. Streaming and stored responses are disabled.",
      inputSchema: createOpenResponseSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ request }, extra) =>
      runTool(() =>
        client.createOpenResponse({ ...request, stream: false, store: false }, extra.signal),
      ),
  );

  server.registerTool(
    "get_organization_balance",
    {
      title: "Get organization API balance",
      description:
        "Read spendable API Platform organization credits. Requires QUIVERAI_ADMIN_API_KEY with billing_read or * authority. If no admin key is configured, QUIVERAI_API_KEY is tried and a project key will normally receive a permission error.",
      inputSchema: getOrganizationBalanceSchema,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (_args, extra) => runTool(() => adminClient.getOrganizationBalance(extra.signal)),
  );

  return server;
}

export type { QuiverResponseMetadata };
