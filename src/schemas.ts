import { z } from "zod";

const model = z.string().trim().min(1).describe("Model ID returned by list_models, for example arrow-2.");
const reasoningEffort = z.enum(["low", "medium", "high", "xhigh"]);
const prompt = z.string().min(1).max(10_000);
const maxOutputTokens = z.number().int().min(1).max(65_536);

const samplingFields = {
  max_output_tokens: maxOutputTokens.optional(),
  presence_penalty: z
    .number()
    .min(-2)
    .max(2)
    .nullable()
    .optional()
    .describe("Omit this field for models that do not list presence_penalty support, including Arrow 2 Telos."),
  temperature: z
    .number()
    .min(0)
    .max(2)
    .nullable()
    .optional()
    .describe("Omit this field if the selected model does not list temperature support."),
  top_p: z
    .number()
    .positive()
    .max(1)
    .nullable()
    .optional()
    .describe("Omit this field if the selected model does not list top_p support."),
};

const viewBox = z.object({
  height: z.number().positive(),
  minX: z.number(),
  minY: z.number(),
  width: z.number().positive(),
});

const attributes = z.object({ viewBox: viewBox.nullable().optional() }).nullable().optional();

const httpUrl = z.url({ protocol: /^https?$/, error: "Provide an HTTP or HTTPS URL." });
const rawBase64 = z.base64({ error: "Provide raw base64 without a data URL prefix." }).min(1);

const imageReference = z.union([
  z.object({ url: httpUrl.describe("Public HTTP(S) image URL.") }).strict(),
  z
    .object({
      base64: rawBase64.max(16_777_216).describe("Raw base64 image data, without a data-URL prefix."),
    })
    .strict(),
  httpUrl.describe("Shorthand for a public HTTP(S) image URL."),
]);

const svgSource = z.union([
  z.object({ url: httpUrl.describe("Public HTTP(S) SVG URL.") }).strict(),
  z
    .object({
      base64: rawBase64.max(1_066_668).describe("Raw base64 SVG markup, without a data-URL prefix."),
    })
    .strict(),
]);

export const listModelsSchema = {};

export const getModelSchema = { model };

export const generateSvgSchema = {
  model,
  prompt: prompt.describe("Description of the SVG to generate."),
  instructions: z.string().min(1).optional().describe("Additional style or formatting guidance."),
  n: z.number().int().min(1).max(16).optional().describe("Requested number of outputs (1-16)."),
  reasoning_effort: reasoningEffort.optional(),
  references: z
    .array(imageReference)
    .max(14)
    .optional()
    .describe("Optional style/composition references. The selected model may impose a lower limit."),
  attributes,
  ...samplingFields,
};

export const vectorizeSvgSchema = {
  model,
  image: imageReference.describe("Image to convert to SVG."),
  auto_crop: z.boolean().optional().describe("Crop to the dominant subject before vectorization."),
  target_size: z.number().int().min(128).max(4096).optional(),
  reasoning_effort: reasoningEffort.optional(),
  attributes,
  ...samplingFields,
};

export const editSettings = z
  .object({
    max_output_tokens: maxOutputTokens.nullable().optional(),
    orchestrator_max_output_tokens: maxOutputTokens.nullable().optional(),
    shallow_max_output_tokens: maxOutputTokens.nullable().optional(),
    temperature: z.number().min(0).max(2).nullable().optional(),
  })
  .strict()
  .nullable()
  .optional();

export const editSvgSchema = {
  model,
  prompt: prompt.describe("Instruction describing how to edit the source SVG."),
  svg: z
    .string()
    .min(1)
    .max(200_000)
    .optional()
    .describe("Inline SVG markup. Provide exactly one of svg or svg_source."),
  svg_source: svgSource.optional().describe("Remote or base64 SVG. Provide exactly one of svg or svg_source."),
  reference_images: z.array(imageReference).max(4).nullable().optional(),
  settings: editSettings,
  max_review_steps: z.number().int().min(0).max(5).optional(),
  reasoning_effort: reasoningEffort.optional(),
};

export const animateSvgSchema = {
  model,
  svg_source: svgSource.describe("Remote or base64 SVG source to animate."),
  prompt: prompt.optional().describe("Optional animation instruction; otherwise the model chooses."),
  reasoning_effort: reasoningEffort.optional(),
  max_output_tokens: maxOutputTokens.optional(),
  temperature: z.number().min(0).max(2).optional(),
};

export const createOpenResponseSchema = {
  request: z
    .looseObject({ model })
    .describe(
      "Open Responses request object. Must include model and normally input. May include tools and tool_choice. The server forces stream:false and store:false; replay prior input/output items to continue a tool loop.",
    ),
};

export const getOrganizationBalanceSchema = {};
