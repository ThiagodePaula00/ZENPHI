import { io, type Socket } from "socket.io-client";

import { getAccessToken, getAuthState, subscribeAuth } from "./auth";

const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

type Handler = (payload: unknown) => void;

const handlers = new Map<string, Set<Handler>>();
let socket: Socket | null = null;
let wired = false;

function attach(active: Socket) {
  for (const [event, set] of handlers) {
    for (const handler of set) active.on(event, handler);
  }
}

function disconnect() {
  if (!socket) return;

  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
}

function connect() {
  if (typeof window === "undefined") return;

  const token = getAccessToken();

  if (getAuthState().status !== "authenticated" || !token) {
    disconnect();
    return;
  }

  if (socket) {
    socket.auth = { token };

    if (!socket.connected) socket.connect();
    return;
  }

  socket = io(SOCKET_URL || undefined, {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    auth: { token },
    reconnection: true,
  });
  attach(socket);
}

function ensureAuthSync() {
  if (wired || typeof window === "undefined") return;

  wired = true;
  subscribeAuth(() => {
    if (getAuthState().status === "authenticated") connect();
    else disconnect();
  });
}

/** Subscribes to a real-time order event. Returns the unsubscribe function. */
export function onOrderEvent<T>(
  event: string,
  handler: (payload: T) => void,
): () => void {
  ensureAuthSync();

  const set = handlers.get(event) ?? new Set<Handler>();
  const wrapped = handler as Handler;

  set.add(wrapped);
  handlers.set(event, set);
  connect();
  socket?.on(event, wrapped);

  return () => {
    set.delete(wrapped);
    socket?.off(event, wrapped);
  };
}
