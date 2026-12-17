import { NextResponse } from "next/server";

import {
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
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
