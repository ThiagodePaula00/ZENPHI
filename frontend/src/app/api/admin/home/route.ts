import { NextResponse, type NextRequest } from "next/server";

import {
  BACKEND_URL,
  FRONTEND_URL,
  callBackend,
} from "../../../../lib/server/auth";

export async function PUT(request: NextRequest) {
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

  const declaredLength = Number(request.headers.get("content-length"));

  if (Number.isFinite(declaredLength) && declaredLength > 100_000) {
    return NextResponse.json(
      { message: "Conteúdo da Home muito grande." },
      { status: 413 },
    );
  }

  const body = await request.text();

  if (body.length > 100_000) {
    return NextResponse.json(
      { message: "Conteúdo da Home muito grande." },
      { status: 413 },
    );
  }

  try {
    const response = await fetch(`${BACKEND_URL}/admin/home`, {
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

    const result = new NextResponse(text || null, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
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
