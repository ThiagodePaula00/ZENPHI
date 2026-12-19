import { NextResponse, type NextRequest } from "next/server";

import {
  BACKEND_URL,
  FRONTEND_URL,
  callBackend,
} from "../../../../lib/server/auth";

const MAX_BYTES = 5 * 1024 * 1024;
const MODES = new Set(["default", "cutout"]);

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return NextResponse.json({ message: "Sessão inválida." }, { status: 401 });
  }

  const me = await callBackend("/auth/me", {
    method: "GET",
    authorization,
  });
  const user = me.data as { role?: unknown } | null;

  if (!me.ok || !user) {
    return NextResponse.json({ message: "Sessão inválida." }, { status: 401 });
  }

  if (user.role !== "admin") {
    return NextResponse.json(
      { message: "Acesso restrito a administradores." },
      { status: 403 },
    );
  }

  const origin = request.headers.get("origin");

  if (origin !== FRONTEND_URL) {
    return NextResponse.json(
      { message: "Origem não permitida." },
      { status: 403 },
    );
  }

  const mode = request.nextUrl.searchParams.get("mode") ?? "default";

  if (!MODES.has(mode)) {
    return NextResponse.json(
      { message: "Modo de imagem inválido." },
      { status: 400 },
    );
  }

  const declaredLength = Number(request.headers.get("content-length"));

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES + 64 * 1024) {
    return NextResponse.json(
      { message: "Arquivo muito grande. O limite é 5 MB." },
      { status: 413 },
    );
  }

  let incoming: FormData;

  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json({ message: "Requisição inválida." }, { status: 400 });
  }

  const file = incoming.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { message: "Envie um arquivo de imagem." },
      { status: 400 },
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { message: "Arquivo muito grande. O limite é 5 MB." },
      { status: 413 },
    );
  }

  const outgoing = new FormData();
  outgoing.append("file", file, file.name);

  try {
    const response = await fetch(
      `${BACKEND_URL}/admin/uploads?mode=${encodeURIComponent(mode)}`,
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
    return NextResponse.json(
      { message: "Serviço indisponível no momento. Tente novamente." },
      { status: 502 },
    );
  }
}
