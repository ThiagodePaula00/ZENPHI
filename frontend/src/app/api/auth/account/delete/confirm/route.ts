import {
  authError,
  forwardAuthAction,
  isValidToken,
} from "../../../_shared";

export async function POST(request: Request) {
  let body: { token?: unknown };

  try {
    body = (await request.json()) as { token?: unknown };
  } catch {
    return authError("Requisição inválida.", 400);
  }

  if (!isValidToken(body.token)) {
    return authError("Link inválido ou expirado.", 400);
  }

  return forwardAuthAction(
    request,
    "/auth/account/delete/confirm",
    { token: body.token },
    "Link inválido ou expirado.",
    "Exclusão agendada para daqui a 7 dias. Guarde o e-mail com o link para cancelar.",
  );
}
