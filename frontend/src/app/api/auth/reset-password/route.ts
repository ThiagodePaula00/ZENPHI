import { authError, forwardAuthAction, isValidToken, readAuthJson } from "../_shared";

export async function POST(request: Request) {
  const parsed = await readAuthJson<{ token?: unknown; newPassword?: unknown }>(
    request,
  );

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;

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
