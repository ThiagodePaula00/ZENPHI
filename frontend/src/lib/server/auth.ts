export const BACKEND_URL =
  process.env.API_URL_INTERNAL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3002";

export const FRONTEND_URL =
  process.env.FRONTEND_URL ??
  process.env.NEXT_PUBLIC_SITE_URL ??
  "http://localhost:3003";

export const REFRESH_COOKIE = "__Secure-zen_refresh";
export const REFRESH_COOKIE_PATH = "/api/auth";

export type BackendResult = {
  ok: boolean;
  status: number;
  data: unknown;
  retryAfter: string | null;
};

export async function callBackend(
  path: string,
  init: {
    method: string;
    body?: unknown;
    origin?: string;
    authorization?: string;
  },
): Promise<BackendResult> {
  try {
    const headers: Record<string, string> = {
      accept: "application/json",
      "content-type": "application/json",
      origin: init.origin ?? FRONTEND_URL,
    };

    if (init.authorization) headers.authorization = init.authorization;

    const response = await fetch(`${BACKEND_URL}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });

    const text = await response.text();
    let data: unknown = null;

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    return {
      ok: response.ok,
      status: response.status,
      data,
      retryAfter: response.headers.get("retry-after"),
    };
  } catch {
    return {
      ok: false,
      status: 502,
      data: { message: "Serviço indisponível no momento. Tente novamente." },
      retryAfter: null,
    };
  }
}

export function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;

    if (typeof message === "string") return message;
    if (Array.isArray(message) && typeof message[0] === "string") {
      return message[0];
    }
  }

  return fallback;
}
