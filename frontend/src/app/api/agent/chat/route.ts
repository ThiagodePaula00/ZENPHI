import { NextResponse, type NextRequest } from "next/server";

import {
  BodyTooLargeError,
  readBodyWithLimit,
} from "../../../../lib/server/body-limit";
import { backendUrl } from "../../../../lib/server/auth";
import { jsonNoStore, tooLargeResponse } from "../../../../lib/server/http";

const AGENT_BODY_LIMIT = 8 * 1024;

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return jsonNoStore({ message: "Sessão inválida." }, 401);
  }

  let body: string;

  try {
    body = await readBodyWithLimit(request, AGENT_BODY_LIMIT);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return tooLargeResponse("Mensagem muito grande.");
    }

    return jsonNoStore({ message: "Requisição inválida." }, 400);
  }

  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
    authorization,
  };
  const origin = request.headers.get("origin");

  if (origin) headers.origin = origin;

  try {
    const response = await fetch(`${backendUrl()}/agent/chat`, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
    });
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
