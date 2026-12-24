import { useSyncExternalStore } from "react";

import { setBagCount } from "./bag";
import { solveChallengeProof } from "./pow";

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  emailVerified: boolean;
  pendingEmail: string | null;
  deletionScheduledFor: string | null;
};

export type AuthState = {
  status: "loading" | "authenticated" | "anonymous";
  user: PublicUser | null;
};

export type ApiOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const SERVER_STATE: AuthState = { status: "loading", user: null };

let state: AuthState = SERVER_STATE;
let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let bootstrapInFlight: Promise<boolean> | null = null;

const listeners = new Set<() => void>();

function emit(next: AuthState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function subscribeAuth(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getAuthState(): AuthState {
  return state;
}

export function getServerAuthState(): AuthState {
  return SERVER_STATE;
}

export function getAccessToken(): string | null {
  return accessToken;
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

function setAnonymous() {
  accessToken = null;
  setBagCount(0);
  emit({ status: "anonymous", user: null });
}

function setAuthenticated(token: string, user: PublicUser) {
  accessToken = token;
  emit({ status: "authenticated", user });
}

async function syncBagCount() {
  try {
    const response = await apiFetch<{ itemCount: number }>("/cart");

    setBagCount(response.itemCount);
  } catch {
    // No cart or expired session: keep the current counter.
  }
}

async function refreshAccess(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });

      if (!response.ok) {
        setAnonymous();
        return false;
      }

      const data = (await response.json()) as {
        accessToken: string;
        user: PublicUser;
      };

      setAuthenticated(data.accessToken, data.user);
      await syncBagCount();

      return true;
    } catch {
      setAnonymous();
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export function bootstrapAuth(): Promise<boolean> {
  if (!bootstrapInFlight) {
    bootstrapInFlight = refreshAccess().finally(() => {
      bootstrapInFlight = null;
    });
  }

  return bootstrapInFlight;
}

/** Reloads the current user (verification, pending email, deletion state). */
export async function refreshCurrentUser(): Promise<PublicUser | null> {
  if (!accessToken) return null;

  try {
    const user = await apiFetch<PublicUser>("/auth/me");

    if (user && typeof user.id === "string" && accessToken) {
      setAuthenticated(accessToken, user);
      return user;
    }
  } catch {
    // Keep the current state when the refresh fails.
  }

  return null;
}

/** Fetches the API through the Next proxy. Renews the access token once on 401. */
export async function apiFetch<T>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const method = options.method ?? "GET";

  const send = () => {
    const headers: Record<string, string> = {
      accept: "application/json",
      ...(options.headers ?? {}),
    };

    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    const multipart = typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !multipart) headers["content-type"] = "application/json";

    return fetch(`/api/backend${path}`, {
      method,
      headers,
      body:
        options.body === undefined ? undefined : multipart ? options.body as FormData : JSON.stringify(options.body),
      credentials: "same-origin",
      cache: "no-store",
    });
  };

  let response = await send();

  if (response.status === 401 && accessToken) {
    const renewed = await refreshAccess();

    if (renewed) response = await send();
  }

  if (response.status === 204) return undefined as T;

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível concluir a ação."),
      response.status,
    );
  }

  return data as T;
}

function sendAuth(
  path: "/api/auth/login" | "/api/auth/register",
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function submitAuth(
  path: "/api/auth/login" | "/api/auth/register",
  action: "login" | "register",
  body: Record<string, unknown>,
): Promise<PublicUser> {
  let response: Response;

  try {
    response = await sendAuth(path, body);
  } catch {
    throw new ApiError("Não foi possível conectar. Tente novamente.", 0);
  }

  // After repeated failures the server asks for a proof of work (428).
  if (response.status === 428) {
    try {
      const proof = await solveChallengeProof(action);

      response = await sendAuth(path, { ...body, ...proof });
    } catch (error) {
      throw new ApiError(
        error instanceof Error
          ? error.message
          : "Não foi possível concluir a verificação.",
        0,
      );
    }
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível concluir a ação."),
      response.status,
    );
  }

  const payload = data as { accessToken: string; user: PublicUser };

  setAuthenticated(payload.accessToken, payload.user);
  await syncBagCount();

  return payload.user;
}

export function login(email: string, password: string): Promise<PublicUser> {
  return submitAuth("/api/auth/login", "login", { email, password });
}

export function register(
  name: string,
  email: string,
  password: string,
): Promise<PublicUser> {
  return submitAuth("/api/auth/register", "register", { name, email, password });
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const send = () =>
    fetch("/api/auth/password", {
      method: "PATCH",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${accessToken ?? ""}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

  let response: Response;

  try {
    response = await send();

    if (response.status === 401) {
      const renewed = await refreshAccess();

      if (renewed) response = await send();
    }
  } catch {
    throw new ApiError("Não foi possível conectar. Tente novamente.", 0);
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível trocar a senha."),
      response.status,
    );
  }

  const payload = data as { accessToken: string; user: PublicUser };

  if (payload.accessToken && payload.user) {
    setAuthenticated(payload.accessToken, payload.user);
  }
}

export async function changeEmail(
  email: string,
  password: string,
): Promise<string> {
  const data = await apiFetch<{ message?: string }>("/auth/email", {
    method: "PATCH",
    body: { email, password },
  });

  await refreshCurrentUser();

  return (
    data?.message ??
    "Enviamos um link de confirmação para o novo e-mail e um aviso para o endereço atual."
  );
}

export async function cancelPendingEmailChange(): Promise<string> {
  const data = await apiFetch<{ message?: string }>("/auth/email/cancel", {
    method: "POST",
    body: {},
  });

  await refreshCurrentUser();

  return data?.message ?? "Solicitação de troca de e-mail cancelada.";
}

export async function resendVerification(): Promise<string> {
  const data = await apiFetch<{ message?: string }>(
    "/auth/resend-verification",
    { method: "POST", body: {} },
  );

  return (
    data?.message ??
    "Se o seu e-mail ainda estiver pendente de verificação, enviaremos um novo link."
  );
}

export async function requestAccountDeletion(password: string): Promise<string> {
  const data = await apiFetch<{ message?: string }>("/auth/account/delete", {
    method: "POST",
    body: { password },
  });

  await refreshCurrentUser();

  return (
    data?.message ??
    "Enviamos um link de confirmação para o seu e-mail. Ele vale por 1 hora."
  );
}

export async function cancelAccountDeletion(): Promise<string> {
  const data = await apiFetch<{ message?: string }>(
    "/auth/account/delete/cancel",
    { method: "POST", body: {} },
  );

  await refreshCurrentUser();

  return data?.message ?? "Exclusão da conta cancelada.";
}

export async function logout(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Even without network, the local state is cleared.
  }

  setAnonymous();
}

export type UploadedImage = {
  filename: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  format: "webp";
  mode: "default" | "cutout";
};

/** Sends one image through the server-side admin upload proxy. */
export async function uploadImage(
  file: File,
  mode: "default" | "cutout" = "default",
): Promise<UploadedImage> {
  const send = () => {
    const form = new FormData();
    form.append("file", file, file.name);

    return fetch(`/api/admin/uploads?mode=${mode}`, {
      method: "POST",
      headers: accessToken
        ? { authorization: `Bearer ${accessToken}` }
        : undefined,
      body: form,
      credentials: "same-origin",
      cache: "no-store",
    });
  };

  let response: Response;

  try {
    response = await send();

    if (response.status === 401 && accessToken) {
      const renewed = await refreshAccess();
      if (renewed) response = await send();
    }
  } catch {
    throw new ApiError("Não foi possível conectar. Tente novamente.", 0);
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível enviar a imagem."),
      response.status,
    );
  }

  return data as UploadedImage;
}

/** Saves the Home content through the Next route and revalidates the cache. */
export async function saveAdminHome<T>(body: unknown): Promise<T> {
  const send = () =>
    fetch("/api/admin/home", {
      method: "PUT",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

  let response: Response;

  try {
    response = await send();

    if (response.status === 401 && accessToken) {
      const renewed = await refreshAccess();
      if (renewed) response = await send();
    }
  } catch {
    throw new ApiError("Não foi possível conectar. Tente novamente.", 0);
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      messageFrom(data, "Não foi possível salvar a Home."),
      response.status,
    );
  }

  return data as T;
}

export function useAuth(): AuthState {
  return useSyncExternalStore(
    subscribeAuth,
    getAuthState,
    getServerAuthState,
  );
}

/** Accepts only internal paths to prevent open redirects. */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";

  if (next.includes("\\")) return "/";

  return next;
}
