import { authError, forwardAuthAction, readAuthJson } from "../_shared";

export async function POST(request: Request) {
  const parsed = await readAuthJson<{
    email?: unknown;
    challengeId?: unknown;
    nonce?: unknown;
  }>(request);

  if (!parsed.ok) return parsed.response;

  const body = parsed.body;

  if (typeof body.email !== "string") {
    return authError("Informe um e-mail válido.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/forgot-password",
    {
      email: body.email,
      challengeId:
        typeof body.challengeId === "string" ? body.challengeId : undefined,
      nonce: typeof body.nonce === "string" ? body.nonce : undefined,
    },
    "Não foi possível enviar as instruções.",
    "Se existir uma conta com este e-mail, enviaremos as instruções para redefinir a senha.",
    202,
  );
}
