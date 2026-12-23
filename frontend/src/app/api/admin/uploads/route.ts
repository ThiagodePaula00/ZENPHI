import { NextResponse, type NextRequest } from "next/server";

import {
  backendUrl,
  callBackend,
  frontendUrl,
} from "../../../../lib/server/auth";
import { jsonNoStore } from "../../../../lib/server/http";

const MAX_BYTES = 5 * 1024 * 1024;
const MODES = new Set(["default", "cutout"]);

export async function POST(request: NextRequest) {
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

  const mode = request.nextUrl.searchParams.get("mode") ?? "default";

  if (!MODES.has(mode)) {
    return jsonNoStore({ message: "Modo de imagem inválido." }, 400);
  }

  const declaredLength = Number(request.headers.get("content-length"));

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES + 64 * 1024) {
    return jsonNoStore(
      { message: "Arquivo muito grande. O limite é 5 MB." },
      413,
    );
  }

  let incoming: FormData;

  try {
    incoming = await request.formData();
  } catch {
    return jsonNoStore({ message: "Requisição inválida." }, 400);
  }

  const file = incoming.get("file");

  if (!(file instanceof File)) {
    return jsonNoStore({ message: "Envie um arquivo de imagem." }, 400);
  }

  if (file.size > MAX_BYTES) {
    return jsonNoStore(
      { message: "Arquivo muito grande. O limite é 5 MB." },
      413,
    );
  }

  const outgoing = new FormData();
  outgoing.append("file", file, file.name);

  try {
    const response = await fetch(
      `${backendUrl()}/admin/uploads?mode=${encodeURIComponent(mode)}`,
      {
        method: "POST",
        headers: {
          accept: "application/json",
          authorization,
          origin,
        },
        body: outgoing,
        cache: "no-store",
      },
    );
    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "application/json";
    const result = new NextResponse(text || null, {
      status: response.status,
      headers: { "content-type": contentType, "cache-control": "no-store" },
    });
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) result.headers.set("retry-after", retryAfter);

    return result;
  } catch {
    return jsonNoStore(
      { message: "Serviço indisponível no momento. Tente novamente." },
      502,
    );
  }
}
