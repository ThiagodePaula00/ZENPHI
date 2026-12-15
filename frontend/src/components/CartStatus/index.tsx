"use client";

import { useSyncExternalStore } from "react";

import EmptyState from "../EmptyState";
import { getBagCount, subscribeBag } from "../../lib/bag";

export default function CartStatus() {
  const itemCount = useSyncExternalStore(subscribeBag, getBagCount, () => 0);

  if (itemCount === 0) {
    return <EmptyState>Seu carrinho está vazio.</EmptyState>;
  }

  return (
    <p className="border-y border-border py-8 text-center text-sm text-foreground-muted">
      Você tem {itemCount} {itemCount === 1 ? "item" : "itens"} no carrinho.
    </p>
  );
}
