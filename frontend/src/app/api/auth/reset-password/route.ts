import { authError, forwardAuthAction, isValidToken } from "../_shared";

export async function POST(request: Request) {
  let body: { token?: unknown; newPassword?: unknown };

  try {
    body = (await request.json()) as {
      token?: unknown;
      newPassword?: unknown;
    };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  if (!isValidToken(body.token)) {
    return authError("Link inválido ou expirado.", 400);
  }

  if (typeof body.newPassword !== "string") {
    return authError("Informe a nova senha.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/reset-password",
    { token: body.token, newPassword: body.newPassword },
    "Não foi possível redefinir a senha.",
    "Senha redefinida. Entre novamente.",
  );
}
