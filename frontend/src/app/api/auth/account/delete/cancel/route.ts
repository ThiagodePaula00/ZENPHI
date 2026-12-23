import { authError, forwardAuthAction, isValidToken, readAuthJson } from "../../../_shared";

export async function POST(request: Request) {
  const parsed = await readAuthJson<{ token?: unknown }>(request);

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;

  if (!isValidToken(body.token)) {
    return authError("Link inválido ou expirado.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/account/delete/cancel",
    { token: body.token },
    "Link inválido ou expirado.",
    "Exclusão da conta cancelada no ZENφ. Sua conta continua ativa.",
  );
}
