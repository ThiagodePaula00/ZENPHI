import { NextRequest, NextResponse } from "next/server";

import { BodyTooLargeError, readBodyWithLimit, readBytesWithLimit } from "../../../../lib/server/body-limit";
import { backendUrl } from "../../../../lib/server/auth";
import { jsonNoStore, tooLargeResponse } from "../../../../lib/server/http";

const BACKEND_BODY_LIMIT = 256 * 1024;

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const baseUrl = backendUrl();
  const target = `${baseUrl}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const headers = new Headers({ accept: "application/json" });

  const authorization = request.headers.get("authorization");

  if (authorization) headers.set("authorization", authorization);

  const contentType = request.headers.get("content-type");

  if (contentType) headers.set("content-type", contentType);

  const origin = request.headers.get("origin");

  if (origin) headers.set("origin", origin);

  const cookie = request.headers.get("cookie");

  if (cookie) headers.set("cookie", cookie);

  const idempotencyKey = request.headers.get("idempotency-key");

  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey);

  const method = request.method;
  const hasBody = !["GET", "HEAD"].includes(method);
  let body: string | ArrayBuffer | undefined;

  if (hasBody) {
    try {
      const mediaUpload = contentType?.startsWith("multipart/form-data") &&
        (path[0] === "product-reviews" ||
          path[0] === "profile-photo" ||
          (path[0] === "orders" && path[2] === "returns"));
      body = mediaUpload
        ? await readBytesWithLimit(request, 21 * 1024 * 1024)
        : await readBodyWithLimit(request, BACKEND_BODY_LIMIT);
    } catch (error) {
      if (error instanceof BodyTooLargeError) return tooLargeResponse();
      return jsonNoStore({ message: "Requisição inválida." }, 400);
    }
  }

  try {
    const response = await fetch(target, {
      method,
      headers,
      body,
      cache: "no-store",
    });

    const text = await response.text();

    const responseHeaders: Record<string, string> = {
      "content-type": response.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    };
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) responseHeaders["retry-after"] = retryAfter;

    const setCookie = response.headers.get("set-cookie");

    if (setCookie) responseHeaders["set-cookie"] = setCookie;

    return new NextResponse(text || null, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch {
    return jsonNoStore(
      { message: "Serviço indisponível no momento. Tente novamente." },
      502,
    );
  }
}

export {
  proxy as DELETE,
  proxy as GET,
  proxy as PATCH,
  proxy as POST,
  proxy as PUT,
};
