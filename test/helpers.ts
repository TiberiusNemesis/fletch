export const TOOL_NAMES = [
  "animate_svg",
  "create_open_response",
  "edit_svg",
  "generate_svg",
  "get_model",
  "get_organization_balance",
  "list_models",
  "vectorize_svg",
];

export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
}

export async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the promise to reject.");
}
