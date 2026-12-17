"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { ProductSize } from "../../lib/api";
import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { setBagCount } from "../../lib/bag";
import { formatPrice, variantLabel } from "../../lib/catalog";
import { loadFavorites, resetFavorites, setFavorite } from "../../lib/favorites";

type FavoriteItem = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  compareAtPriceCents: number | null;
  favoritedAt: string;
};

export default function FavoritesList() {
  const router = useRouter();
  const { status } = useAuth();
  const [items, setItems] = useState<FavoriteItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (status === "anonymous") {
      resetFavorites();
      router.replace("/entrar?next=/favoritos");
      return;
    }

    if (status !== "authenticated") return;

    void loadFavorites();

    let cancelled = false;

    apiFetch<FavoriteItem[]>("/favorites")
      .then((data) => {
        if (cancelled) return;
        setItems(data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível carregar os favoritos.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [status, router]);

  async function addToCart(item: FavoriteItem) {
    if (busyId) return;

    setBusyId(item.id);
    setError(null);
    setMessage(null);

    try {
      const cart = await apiFetch<{ itemCount: number }>("/cart/items", {
        method: "POST",
        body: { variantId: item.variantId, quantity: 1 },
      });

      setBagCount(cart.itemCount);
      setMessage(`${item.productName} foi adicionado ao carrinho.`);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível adicionar ao carrinho.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: FavoriteItem) {
    if (busyId) return;

    setBusyId(item.id);
    setError(null);
    setMessage(null);

    try {
      await setFavorite(item.variantId, false);
      setItems((current) =>
        current ? current.filter((entry) => entry.variantId !== item.variantId) : current,
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível remover dos favoritos.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (status !== "authenticated" || !items) {
    if (error) {
      return <p className="py-8 text-center text-sm text-foreground-muted">{error}</p>;
    }

    return (
      <p className="py-8 text-center text-sm text-foreground-muted">
        Carregando favoritos...
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <div className="border-y border-border py-8 text-center text-sm text-foreground-muted">
        <p>Você ainda não tem itens favoritos.</p>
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
      {message ? (
        <p
          className="mb-4 border-l-2 border-border pl-3 text-sm text-foreground-muted"
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      ) : null}

      <ul className="divide-y divide-border border-y border-border">
        {items.map((item) => (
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
              <p className="flex flex-wrap items-baseline gap-2 text-sm">
                <span>{formatPrice(item.unitPriceCents)}</span>
                {item.compareAtPriceCents ? (
                  <span className="text-xs text-foreground-muted line-through">
                    {formatPrice(item.compareAtPriceCents)}
                  </span>
                ) : null}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button
                  className="flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-4 text-[0.6rem] uppercase tracking-[0.16em] text-background transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => addToCart(item)}
                >
                  Adicionar ao carrinho
                </button>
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
          </li>
        ))}
      </ul>
    </div>
  );
}
