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
    "/auth/verify-email",
    { token: body.token },
    "Link inválido ou expirado.",
    "E-mail verificado. Sua conta está pronta.",
  );
}
