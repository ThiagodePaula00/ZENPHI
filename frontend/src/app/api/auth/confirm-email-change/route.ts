import { authError, forwardAuthAction, isValidToken, readAuthJson } from "../_shared";

export async function POST(request: Request) {
  const parsed = await readAuthJson<{ token?: unknown }>(request);

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;

  if (!isValidToken(body.token)) {
    return authError("Link inválido ou expirado.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/confirm-email-change",
    { token: body.token },
    "Link inválido ou expirado.",
    "E-mail alterado. Entre novamente com o novo endereço.",
  );
}
