"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { ProductSize } from "../../lib/api";
import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { setBagCount } from "../../lib/bag";
import { formatPrice, variantLabel } from "../../lib/catalog";

type CartItem = {
  id: string;
  variantId: string;
  quantity: number;
  productSlug: string;
  productName: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
};

type CartView = {
  items: CartItem[];
  itemCount: number;
  totalCents: number;
};

export default function CartStatus() {
  const router = useRouter();
  const { status } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/entrar?next=/carrinho");
      return;
    }

    if (status !== "authenticated") return;

    let cancelled = false;

    apiFetch<CartView>("/cart")
      .then((data) => {
        if (cancelled) return;
        setCart(data);
        setBagCount(data.itemCount);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível carregar o carrinho.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [status, router]);

  async function changeQuantity(item: CartItem, quantity: number) {
    if (quantity < 1 || quantity > 10 || busyId) return;

    setBusyId(item.id);
    setError(null);

    try {
      const data = await apiFetch<CartView>(`/cart/items/${item.id}`, {
        method: "PATCH",
        body: { quantity },
      });

      setCart(data);
      setBagCount(data.itemCount);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível alterar a quantidade.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: CartItem) {
    if (busyId) return;

    setBusyId(item.id);
    setError(null);

    try {
      await apiFetch<void>(`/cart/items/${item.id}`, { method: "DELETE" });
      const data = await apiFetch<CartView>("/cart");

      setCart(data);
      setBagCount(data.itemCount);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível remover o item.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (status !== "authenticated" || !cart) {
    if (error) {
      return <p className="py-8 text-center text-sm text-foreground-muted">{error}</p>;
    }

    return (
      <p className="py-8 text-center text-sm text-foreground-muted">
        Carregando carrinho...
      </p>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="border-y border-border py-8 text-center text-sm text-foreground-muted">
        <p>Seu carrinho está vazio.</p>
        <Link
          className="mt-3 inline-block text-foreground underline underline-offset-4 hover:opacity-70"
          href="/"
        >
          Ver produtos
        </Link>
      </div>
    );
  }

  return (
    <div className="text-left">
      {error ? (
        <p className="mb-4 border-l-2 border-foreground pl-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="divide-y divide-border border-y border-border">
        {cart.items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[72px_1fr] gap-4 py-5 sm:grid-cols-[88px_1fr_auto] sm:items-center"
          >
            <Link
              className="relative block aspect-4/5 overflow-hidden rounded-md bg-foreground/5"
              href={`/produto/${item.productSlug}`}
            >
              {item.imageUrl ? (
                <Image
                  className="object-contain"
                  src={item.imageUrl}
                  alt={item.productName}
                  fill
                  sizes="96px"
                />
              ) : null}
            </Link>

            <div className="flex flex-col gap-1.5">
              <Link
                className="text-[0.72rem] uppercase tracking-[0.14em] no-underline hover:opacity-70"
                href={`/produto/${item.productSlug}`}
              >
                {item.productName}
              </Link>
              <p className="text-xs text-foreground-muted">
                {variantLabel(item.size, item.colorName)}
              </p>
              <p className="text-sm">{formatPrice(item.unitPriceCents)}</p>

              <div className="mt-2 flex items-center gap-3">
                <div className="flex items-center border border-border">
                  <button
                    data-no-spring
                    className="grid size-9 cursor-pointer place-items-center text-base disabled:cursor-not-allowed disabled:opacity-30"
                    type="button"
                    aria-label={`Diminuir quantidade de ${item.productName}`}
                    disabled={item.quantity <= 1 || busyId === item.id}
                    onClick={() => changeQuantity(item, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span
                    className="min-w-8 text-center text-sm"
                    aria-label="Quantidade"
                  >
                    {item.quantity}
                  </span>
                  <button
                    data-no-spring
                    className="grid size-9 cursor-pointer place-items-center text-base disabled:cursor-not-allowed disabled:opacity-30"
                    type="button"
                    aria-label={`Aumentar quantidade de ${item.productName}`}
                    disabled={item.quantity >= 10 || busyId === item.id}
                    onClick={() => changeQuantity(item, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>

                <button
                  className="cursor-pointer text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted underline underline-offset-4 hover:text-foreground disabled:opacity-40"
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => remove(item)}
                >
                  Remover
                </button>
              </div>
            </div>

            <p className="col-start-2 text-sm sm:col-start-3 sm:text-right">
              {formatPrice(item.lineTotalCents)}
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex items-baseline justify-between gap-4">
        <span className="text-[0.65rem] uppercase tracking-[0.16em] text-foreground-muted">
          Total ({cart.itemCount} {cart.itemCount === 1 ? "item" : "itens"})
        </span>
        <span className="text-lg">{formatPrice(cart.totalCents)}</span>
      </div>

      <button
        className="mt-6 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
        type="button"
      >
        Finalizar compra
      </button>
    </div>
  );
}
