import { NextResponse } from "next/server";

import { BACKEND_URL } from "../../../../lib/server/auth";

const FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const { filename } = await context.params;

  if (!FILENAME_PATTERN.test(filename)) {
    return NextResponse.json(
      { message: "Imagem não encontrada." },
      { status: 404 },
    );
  }

  try {
    const response = await fetch(`${BACKEND_URL}/uploads/${filename}`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { message: "Imagem não encontrada." },
        { status: 404 },
      );
    }

    const data = await response.arrayBuffer();

    return new NextResponse(data, {
      status: 200,
      headers: {
        "content-type": "image/webp",
        "content-length": String(data.byteLength),
        "cache-control": "public, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { message: "Imagem indisponível no momento." },
      { status: 502 },
    );
  }
}
