import { NextResponse, type NextRequest } from "next/server";

import { backendUrl } from "../../../../../lib/server/auth";
import { jsonNoStore } from "../../../../../lib/server/http";

const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return jsonNoStore({ message: "Sessão inválida." }, 401);
  }

  const { sessionId } = await context.params;

  if (!SESSION_ID_PATTERN.test(sessionId)) {
    return jsonNoStore({ message: "Sessão inválida." }, 400);
  }

  const headers: Record<string, string> = {
    accept: "application/json",
    authorization,
  };
  const origin = request.headers.get("origin");

  if (origin) headers.origin = origin;

  try {
    const response = await fetch(
      `${backendUrl()}/agent/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
        headers,
        cache: "no-store",
      },
    );
    const text = await response.text();
    const responseHeaders: Record<string, string> = {
      "content-type": response.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    };
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) responseHeaders["retry-after"] = retryAfter;

    return new NextResponse(text || null, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch {
    return jsonNoStore(
      { message: "Serviço indisponível no momento. Tente novamente." },
      502,
    );
  }
}
