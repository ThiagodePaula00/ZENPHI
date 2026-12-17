import { NextRequest } from "next/server";

import { callBackend, errorMessage } from "../../../../lib/server/auth";
import {
  authError,
  isAuthPayload,
  withRefreshCookie,
} from "../_shared";

export async function PATCH(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return authError("Sessão inválida.", 401);
  }

  let body: { email?: unknown; password?: unknown };

  try {
    body = (await request.json()) as {
      email?: unknown;
      password?: unknown;
    };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  const result = await callBackend("/auth/email", {
    method: "PATCH",
    body: {
      email: body.email,
      password: body.password,
    },
    origin: request.headers.get("origin") ?? undefined,
    authorization,
  });

  if (!result.ok || !isAuthPayload(result.data)) {
    return authError(
      errorMessage(result.data, "Não foi possível trocar o e-mail."),
      result.ok ? 502 : result.status,
      result.retryAfter,
    );
  }

  return withRefreshCookie(result.data);
}
