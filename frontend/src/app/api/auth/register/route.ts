import { callBackend, errorMessage } from "../../../../lib/server/auth";
import {
  authError,
  isAuthPayload,
  readAuthJson,
  withRefreshCookie,
} from "../_shared";

type RegisterBody = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  challengeId?: unknown;
  nonce?: unknown;
};

export async function POST(request: Request) {
  const parsed = await readAuthJson<RegisterBody>(request);

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;
  const origin = request.headers.get("origin") ?? undefined;
  const result = await callBackend("/auth/register", {
    method: "POST",
    body: {
      name: body.name,
      email: body.email,
      password: body.password,
      challengeId:
        typeof body.challengeId === "string" ? body.challengeId : undefined,
      nonce: typeof body.nonce === "string" ? body.nonce : undefined,
    },
    origin,
  });

  if (!result.ok || !isAuthPayload(result.data)) {
    return authError(
      errorMessage(result.data, "Não foi possível criar a conta."),
      result.ok ? 502 : result.status,
      result.retryAfter,
    );
  }

  return withRefreshCookie(result.data, 201);
}
