import { useSyncExternalStore } from "react";

export type ActionResult = {
  ok: boolean;
  status: number;
  message: string;
};

const subscribeHash = () => () => {};

/**
 * Reads parameters from the URL fragment. The fragment never reaches server
 * logs, CDN logs or the Referer header.
 */
export function useHashParams(): URLSearchParams {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash,
    () => "",
  );

  return new URLSearchParams(hash.replace(/^#/, ""));
}

function messageFrom(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "message" in data) {
    const message = (data as { message?: unknown }).message;

    if (typeof message === "string") return message;
    if (Array.isArray(message) && typeof message[0] === "string") {
      return message[0];
    }
  }

  return fallback;
}

/** Posts JSON to a Next route handler. Never logs the body (it may hold a token). */
export async function postJson(
  path: string,
  body: Record<string, unknown>,
  fallback: string,
): Promise<ActionResult> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const data: unknown = await response.json().catch(() => null);

    return {
      ok: response.ok,
      status: response.status,
      message: response.ok
        ? messageFrom(data, fallback)
        : messageFrom(data, fallback),
    };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Não foi possível conectar. Tente novamente.",
    };
  }
}

export const linkButtonClasses =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.18em] text-background no-underline transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

export const textLinkClasses =
  "text-[0.62rem] uppercase tracking-[0.16em] underline underline-offset-4 transition-opacity hover:opacity-70";
