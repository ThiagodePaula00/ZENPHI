import {
  authError,
  clearRefreshCookie,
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

  const response = await forwardAuthAction(
    request,
    "/auth/account/delete/confirm",
    { token: body.token },
    "Link inválido ou expirado.",
    "Exclusão agendada para daqui a 7 dias. Para manter a conta, cancele pelo link do e-mail ou entre na conta durante o prazo.",
  );

  // The backend revokes every session on confirmation. Drop the local cookie
  // too so the browser is logged out without a page reload.
  if (response.ok) clearRefreshCookie(response);

  return response;
}
