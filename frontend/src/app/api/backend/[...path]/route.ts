import { NextRequest, NextResponse } from "next/server";

import { BACKEND_URL } from "../../../../lib/server/auth";

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const target = `${BACKEND_URL}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const headers = new Headers({ accept: "application/json" });

  const authorization = request.headers.get("authorization");

  if (authorization) headers.set("authorization", authorization);

  const contentType = request.headers.get("content-type");

  if (contentType) headers.set("content-type", contentType);

  const origin = request.headers.get("origin");

  if (origin) headers.set("origin", origin);

  const cookie = request.headers.get("cookie");

  if (cookie) headers.set("cookie", cookie);

  const method = request.method;
  const hasBody = !["GET", "HEAD"].includes(method);

  try {
    const response = await fetch(target, {
      method,
      headers,
      body: hasBody ? await request.text() : undefined,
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
    return NextResponse.json(
      { message: "Serviço indisponível no momento. Tente novamente." },
      { status: 502 },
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
