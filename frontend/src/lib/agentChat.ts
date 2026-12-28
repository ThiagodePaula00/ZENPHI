import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function openAgentChat() {
  if (open) return;
  open = true;
  emit();
}

export function closeAgentChat() {
  if (!open) return;
  open = false;
  emit();
}

export function useAgentChatOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => open,
    () => false,
  );
}
