import { callBackend, errorMessage } from "../../../../lib/server/auth";
import { authError, isAuthPayload, withRefreshCookie } from "../_shared";

export async function POST(request: Request) {
  let body: { name?: unknown; email?: unknown; password?: unknown };

  try {
    body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  const origin = request.headers.get("origin") ?? undefined;
  const result = await callBackend("/auth/register", {
    method: "POST",
    body: { name: body.name, email: body.email, password: body.password },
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
