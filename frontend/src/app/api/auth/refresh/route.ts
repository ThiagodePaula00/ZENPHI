import { NextRequest } from "next/server";

import {
  REFRESH_COOKIE,
  callBackend,
  errorMessage,
} from "../../../../lib/server/auth";
import {
  authError,
  clearRefreshCookie,
  isAuthPayload,
  withRefreshCookie,
} from "../_shared";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (!refreshToken) {
    return authError("Sessão não encontrada.", 401);
  }

  const result = await callBackend("/auth/refresh", {
    method: "POST",
    body: { refreshToken },
    origin: request.headers.get("origin") ?? undefined,
  });

  if (!result.ok || !isAuthPayload(result.data)) {
    const response = authError(
      errorMessage(result.data, "Sessão inválida."),
      result.status === 401 ? 401 : result.status,
      result.retryAfter,
    );

    return clearRefreshCookie(response);
  }

  return withRefreshCookie(result.data);
}
