import { QuiverApiError, QuiverClient } from "../src/client.ts";

const apiKey = process.env.QUIVERAI_API_KEY?.trim();
if (!apiKey) {
  console.error("QUIVERAI_API_KEY is not set. Run this through zsh to load ~/.zshenv: zsh -lc 'bun run check:api'");
  process.exit(1);
}

try {
  const client = new QuiverClient({ apiKey });
  const response = await client.listModels();
  const body = response.data as { data?: { id: string; supported_operations?: string[] }[] };
  const models = Array.isArray(body.data) ? body.data : [];
  console.log(`QuiverAI authentication succeeded. ${models.length} model(s) available:`);
  for (const model of models) {
    console.log(`- ${model.id}: ${(model.supported_operations ?? []).join(", ") || "no operations listed"}`);
  }
  if (response.metadata.environment) console.log(`Environment: ${response.metadata.environment}`);
  if (response.metadata.request_id) console.log(`Request ID: ${response.metadata.request_id}`);
} catch (error) {
  console.error(error instanceof QuiverApiError ? JSON.stringify(error.details, null, 2) : String(error));
  process.exitCode = 1;
}
