import { NextRequest, NextResponse } from "next/server";

import { REFRESH_COOKIE, callBackend } from "../../../../lib/server/auth";
import { clearRefreshCookie } from "../_shared";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  if (refreshToken) {
    await callBackend("/auth/logout", {
      method: "POST",
      body: { refreshToken },
      origin: request.headers.get("origin") ?? undefined,
    });
  }

  return clearRefreshCookie(
    new NextResponse(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    }),
  );
}
