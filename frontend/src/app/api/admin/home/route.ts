import { NextResponse, type NextRequest } from "next/server";

import {
  BodyTooLargeError,
  readBodyWithLimit,
} from "../../../../lib/server/body-limit";
import {
  backendUrl,
  callBackend,
  frontendUrl,
} from "../../../../lib/server/auth";
import { jsonNoStore, tooLargeResponse } from "../../../../lib/server/http";

const HOME_BODY_LIMIT = 100_000;

export async function PUT(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return jsonNoStore({ message: "Sessão inválida." }, 401);
  }

  const me = await callBackend("/auth/me", {
    method: "GET",
    authorization,
  });
  const user = me.data as { role?: unknown } | null;

  if (!me.ok || !user) {
    return jsonNoStore({ message: "Sessão inválida." }, 401);
  }

  if (user.role !== "admin") {
    return jsonNoStore(
      { message: "Acesso restrito a administradores." },
      403,
    );
  }

  const origin = request.headers.get("origin");

  if (origin !== frontendUrl()) {
    return jsonNoStore({ message: "Origem não permitida." }, 403);
  }

  let body: string;

  try {
    body = await readBodyWithLimit(request, HOME_BODY_LIMIT);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return tooLargeResponse("Conteúdo da Home muito grande.");
    }

    return jsonNoStore({ message: "Requisição inválida." }, 400);
  }

  try {
    const response = await fetch(`${backendUrl()}/admin/home`, {
      method: "PUT",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization,
        origin,
      },
      body,
      cache: "no-store",
    });
    const text = await response.text();

    const headers: Record<string, string> = {
      "content-type": response.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    };
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) headers["retry-after"] = retryAfter;

    return new NextResponse(text || null, {
      status: response.status,
      headers,
    });
  } catch {
    return jsonNoStore(
      { message: "Serviço indisponível no momento. Tente novamente." },
      502,
    );
  }
}
