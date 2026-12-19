import { authError, forwardAuthAction } from "../_shared";

export async function POST(request: Request) {
  let body: { email?: unknown };

  try {
    body = (await request.json()) as { email?: unknown };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  if (typeof body.email !== "string") {
    return authError("Informe um e-mail válido.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/forgot-password",
    { email: body.email },
    "Não foi possível enviar as instruções.",
    "Se existir uma conta com este e-mail, enviaremos as instruções para redefinir a senha.",
    202,
  );
}
