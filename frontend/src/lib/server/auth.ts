function trimUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

/**
 * Backend base URL. In production a missing variable fails the request
 * instead of silently falling back to localhost.
 */
export function backendUrl(): string {
  const value =
    process.env.API_URL_INTERNAL?.trim() ||
    process.env.NEXT_PUBLIC_API_URL?.trim();

  if (value) return trimUrl(value);

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "API_URL_INTERNAL ou NEXT_PUBLIC_API_URL não definida em produção.",
    );
  }

  return "http://localhost:3002";
}

/** Public site URL. Fails in production instead of using localhost. */
export function frontendUrl(): string {
  const value =
    process.env.FRONTEND_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim();

  if (value) return trimUrl(value);

  if (process.env.NODE_ENV === "production") {
    throw new Error("FRONTEND_URL não definida em produção.");
  }

  return "http://localhost:3003";
}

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
  const baseUrl = backendUrl();

  try {
    const headers: Record<string, string> = {
      accept: "application/json",
      "content-type": "application/json",
    };

    // Only forward the real Origin header. A missing Origin must reach the
    // backend as missing so OriginGuard can reject the mutation.
    if (init.origin) headers.origin = init.origin;
    if (init.authorization) headers.authorization = init.authorization;

    const response = await fetch(`${baseUrl}${path}`, {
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
