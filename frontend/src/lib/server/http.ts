import { NextResponse } from "next/server";

/** JSON response that is never cached by browsers or shared caches. */
export function jsonNoStore(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });
}

export function tooLargeResponse(
  message = "Requisição muito grande.",
): NextResponse {
  return jsonNoStore({ message }, 413);
}

export function invalidBodyResponse(): NextResponse {
  return jsonNoStore({ message: "Requisição inválida." }, 400);
}
