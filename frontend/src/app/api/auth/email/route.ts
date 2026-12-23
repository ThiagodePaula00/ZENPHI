import { NextRequest } from "next/server";

import { callBackend, errorMessage } from "../../../../lib/server/auth";
import { jsonNoStore } from "../../../../lib/server/http";
import { authError, readAuthJson } from "../_shared";

export async function PATCH(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return authError("Sessão inválida.", 401);
  }

  const parsed = await readAuthJson<{ email?: unknown; password?: unknown }>(
    request,
  );

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;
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

  return jsonNoStore({ message }, 202);
}
