import { NextRequest } from "next/server";

import { callBackend, errorMessage } from "../../../../lib/server/auth";
import {
  authError,
  isAuthPayload,
  readAuthJson,
  withRefreshCookie,
} from "../_shared";

export async function PATCH(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return authError("Sessão inválida.", 401);
  }

  const parsed = await readAuthJson<{
    currentPassword?: unknown;
    newPassword?: unknown;
  }>(request);

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;
  const result = await callBackend("/auth/password", {
    method: "PATCH",
    body: {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    },
    origin: request.headers.get("origin") ?? undefined,
    authorization,
  });

  if (!result.ok || !isAuthPayload(result.data)) {
    return authError(
      errorMessage(result.data, "Não foi possível trocar a senha."),
      result.ok ? 502 : result.status,
      result.retryAfter,
    );
  }

  return withRefreshCookie(result.data);
}
