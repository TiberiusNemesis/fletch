import { QuiverClient } from "../dist/client.js";

if (!process.env.QUIVERAI_API_KEY?.trim()) {
  console.error("QUIVERAI_API_KEY is not set. Run this through zsh to load ~/.zshenv.");
  process.exit(1);
}

try {
  const client = new QuiverClient({ apiKey: process.env.QUIVERAI_API_KEY });
  const response = await client.listModels();
  const models = Array.isArray(response.data?.data) ? response.data.data : [];
  console.log(`QuiverAI authentication succeeded. ${models.length} model(s) available:`);
  for (const model of models) {
    console.log(`- ${model.id}: ${(model.supported_operations ?? []).join(", ") || "no operations listed"}`);
  }
  if (response.metadata.environment) {
    console.log(`Environment: ${response.metadata.environment}`);
  }
  if (response.metadata.request_id) {
    console.log(`Request ID: ${response.metadata.request_id}`);
  }
} catch (error) {
  console.error(error instanceof Error ? JSON.stringify(error.details ?? error.message, null, 2) : String(error));
  process.exitCode = 1;
}
