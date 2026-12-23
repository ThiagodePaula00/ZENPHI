import { NextResponse } from "next/server";

import { BodyTooLargeError, readJsonBody } from "../../../lib/server/body-limit";
import { callBackend, errorMessage } from "../../../lib/server/auth";
import {
  invalidBodyResponse,
  jsonNoStore,
  tooLargeResponse,
} from "../../../lib/server/http";

export type AuthPayload = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: { id: string; email: string; name: string; role: "user" | "admin" };
};

/** Auth route JSON bodies are small; anything above 32 KB is rejected. */
export const AUTH_BODY_LIMIT = 32 * 1024;

export type AuthJsonResult<T> =
  | { ok: true; body: T }
  | { ok: false; response: NextResponse };

export async function readAuthJson<T>(
  request: Request,
): Promise<AuthJsonResult<T>> {
  try {
    return {
      ok: true,
      body: (await readJsonBody(request, AUTH_BODY_LIMIT)) as T,
    };
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return { ok: false, response: tooLargeResponse() };
    }

    return { ok: false, response: invalidBodyResponse() };
  }
}

export function authError(
  message: string,
  status: number,
  retryAfter: string | null = null,
): NextResponse {
  const response = jsonNoStore({ message }, status);

  if (retryAfter) response.headers.set("retry-after", retryAfter);

  return response;
}

export function withRefreshCookie(
  payload: AuthPayload,
  status = 200,
): NextResponse {
  const response = jsonNoStore(
    { accessToken: payload.accessToken, user: payload.user },
    status,
  );

  // __Secure- (not __Host-) because the API is served on another host/origin;
  // Path=/api/auth restricts the cookie to auth routes.
  response.cookies.set("__Secure-zen_refresh", payload.refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/auth",
    expires: new Date(payload.refreshExpiresAt),
  });

  return response;
}

export function clearRefreshCookie(response: NextResponse): NextResponse {
  response.headers.set("cache-control", "no-store");
  response.cookies.set("__Secure-zen_refresh", "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/auth",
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
    origin: request.headers.get("origin") ?? undefined,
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

  return jsonNoStore({ message }, successStatus);
}
