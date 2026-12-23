import { callBackend, errorMessage } from "../../../../lib/server/auth";
import { jsonNoStore } from "../../../../lib/server/http";
import { authError, readAuthJson } from "../_shared";

/** Requests a proof-of-work challenge; the server chooses the difficulty. */
export async function POST(request: Request) {
  const parsed = await readAuthJson<{ action?: unknown }>(request);

  if (!parsed.ok) return parsed.response;

  const result = await callBackend("/auth/challenge", {
    method: "POST",
    body: { action: parsed.body.action },
    origin: request.headers.get("origin") ?? undefined,
  });

  if (!result.ok) {
    return authError(
      errorMessage(result.data, "Não foi possível iniciar a verificação."),
      result.status,
      result.retryAfter,
    );
  }

  return jsonNoStore(result.data ?? {});
}
