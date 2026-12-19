import { NextResponse } from "next/server";

import {
  FRONTEND_URL,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  callBackend,
  errorMessage,
} from "../../../lib/server/auth";

export type AuthPayload = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: { id: string; email: string; name: string; role: "user" | "admin" };
};

export function authError(
  message: string,
  status: number,
  retryAfter: string | null = null,
): NextResponse {
  const response = NextResponse.json({ message }, { status });

  if (retryAfter) response.headers.set("retry-after", retryAfter);

  return response;
}

export function withRefreshCookie(
  payload: AuthPayload,
  status = 200,
): NextResponse {
  const response = NextResponse.json(
    { accessToken: payload.accessToken, user: payload.user },
    { status },
  );

  response.cookies.set(REFRESH_COOKIE, payload.refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    expires: new Date(payload.refreshExpiresAt),
  });

  return response;
}

export function clearRefreshCookie(response: NextResponse): NextResponse {
  response.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    maxAge: 0,
  });

  return response;
}

export function isAuthPayload(data: unknown): data is AuthPayload {
  if (!data || typeof data !== "object") return false;

  const value = data as Record<string, unknown>;

  return (
    typeof value.accessToken === "string" &&
    typeof value.refreshToken === "string" &&
    typeof value.refreshExpiresAt === "string" &&
    typeof value.user === "object" &&
    value.user !== null
  );
}

/** Token sent in the JSON body (never in the URL query or server logs). */
export function isValidToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 20 && value.length <= 200;
}

/**
 * Forwards a token-based auth action to the backend. The response carries a
 * generic message; tokens and session credentials never come back from it.
 */
export async function forwardAuthAction(
  request: Request,
  path: string,
  body: Record<string, unknown>,
  fallbackError: string,
  successMessage: string,
  successStatus = 200,
): Promise<NextResponse> {
  const result = await callBackend(path, {
    method: "POST",
    body,
    origin: request.headers.get("origin") ?? FRONTEND_URL,
  });

  if (!result.ok) {
    return authError(
      errorMessage(result.data, fallbackError),
      result.status,
      result.retryAfter,
    );
  }

  const data =
    result.data && typeof result.data === "object"
      ? (result.data as { message?: unknown })
      : null;
  const message =
    typeof data?.message === "string" ? data.message : successMessage;

  return NextResponse.json({ message }, { status: successStatus });
}
