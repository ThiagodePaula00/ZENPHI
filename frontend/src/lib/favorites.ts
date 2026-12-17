import { useSyncExternalStore } from "react";

import { apiFetch } from "./auth";

type FavoriteItem = {
  variantId: string;
};

const EMPTY = new Set<string>();
const listeners = new Set<() => void>();

let ids = new Set<string>();
let loaded = false;
let loading: Promise<void> | null = null;

function emit(next: Set<string>) {
  ids = next;
  listeners.forEach((listener) => listener());
}

export function resetFavorites() {
  loaded = false;

  if (ids.size > 0) emit(new Set());
}

export function loadFavorites(): Promise<void> {
  if (loaded) return Promise.resolve();

  if (!loading) {
    loading = apiFetch<FavoriteItem[]>("/favorites")
      .then((items) => {
        loaded = true;
        emit(new Set(items.map((item) => item.variantId)));
      })
      .catch(() => {
        // The list is optional; the button still tries to save when clicked.
      })
      .finally(() => {
        loading = null;
      });
  }

  return loading;
}

export async function setFavorite(variantId: string, favorite: boolean) {
  if (favorite) {
    const items = await apiFetch<FavoriteItem[]>("/favorites", {
      method: "POST",
      body: { variantId },
    });

    loaded = true;
    emit(new Set(items.map((item) => item.variantId)));
    return;
  }

  await apiFetch<void>(`/favorites/${variantId}`, { method: "DELETE" });
  const next = new Set(ids);
  next.delete(variantId);
  emit(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useFavoriteIds(): Set<string> {
  return useSyncExternalStore(
    subscribe,
    () => ids,
    () => EMPTY,
  );
}
