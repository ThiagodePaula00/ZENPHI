import { NextRequest, NextResponse } from "next/server";

import { callBackend, errorMessage } from "../../../../lib/server/auth";
import { authError } from "../_shared";

export async function PATCH(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return authError("Sessão inválida.", 401);
  }

  let body: { email?: unknown; password?: unknown };

  try {
    body = (await request.json()) as {
      email?: unknown;
      password?: unknown;
    };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  const result = await callBackend("/auth/email", {
    method: "PATCH",
    body: {
      email: body.email,
      password: body.password,
    },
    origin: request.headers.get("origin") ?? undefined,
    authorization,
  });

  if (!result.ok) {
    return authError(
      errorMessage(result.data, "Não foi possível trocar o e-mail."),
      result.status,
      result.retryAfter,
    );
  }

  const data =
    result.data && typeof result.data === "object"
      ? (result.data as { message?: unknown })
      : null;
  const message =
    typeof data?.message === "string"
      ? data.message
      : "Enviamos um link de confirmação para o novo e-mail e um aviso para o endereço atual.";

  return NextResponse.json({ message }, { status: 202 });
}
