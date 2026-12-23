import { NextResponse } from "next/server";

import { backendUrl } from "../../../../lib/server/auth";
import { jsonNoStore } from "../../../../lib/server/http";

const FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const { filename } = await context.params;

  if (!FILENAME_PATTERN.test(filename)) {
    return jsonNoStore({ message: "Imagem não encontrada." }, 404);
  }

  try {
    const response = await fetch(`${backendUrl()}/uploads/${filename}`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return jsonNoStore({ message: "Imagem não encontrada." }, 404);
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
    return jsonNoStore(
      { message: "Imagem indisponível no momento." },
      502,
    );
  }
}
