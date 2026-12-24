"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { publicUploadUrl, type ProductSize } from "../../lib/api";
import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { formatPrice, variantLabel } from "../../lib/catalog";
import { checkoutOrder, type PaymentMethod } from "../../lib/orders";
import { notifyError } from "../../lib/toast";
import PaymentForm from "../PaymentForm";

type CartItem = {
  id: string;
  productName: string;
  productSlug: string;
  size: ProductSize;
  colorName: string;
  imageUrl: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

type CartView = {
  items: CartItem[];
  itemCount: number;
  totalCents: number;
};

function newKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return "00000000-0000-4000-8000-000000000000";
}

export default function Checkout() {
  const router = useRouter();
  const { status } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [provider, setProvider] = useState<string>("simulated");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idempotencyKey = useRef<string>(newKey());

  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/entrar?next=/checkout");
      return;
    }

    if (status !== "authenticated") return;

    let cancelled = false;

    Promise.all([
      apiFetch<CartView>("/cart"),
      apiFetch<{ provider: string }>("/orders/config"),
    ])
      .then(([cartData, config]) => {
        if (cancelled) return;
        setCart(cartData);
        setProvider(config.provider);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível carregar o checkout.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [status, router]);

  async function pay(input: { method: PaymentMethod; card?: unknown }) {
    if (busy) return;

    setBusy(true);

    try {
      const result = await checkoutOrder(
        {
          method: input.method,
          ...(input.card ? { card: input.card } : {}),
        },
        idempotencyKey.current,
      );

      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }

      idempotencyKey.current = newKey();
      router.push(`/pedidos/${result.order.id}`);
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível concluir o pagamento.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (status !== "authenticated" || !cart) {
    return (
      <p className="py-8 text-center text-sm text-foreground-muted">
        {error ?? "Carregando checkout..."}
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
    <div className="flex flex-col gap-10 text-left">
      <p className="rounded-sm border border-border bg-foreground/5 px-3 py-2 text-xs text-foreground-muted">
        Esta compra não tem etapa de endereço. A entrega é combinada com a loja
        pelo chat do pedido.
      </p>

      <section aria-labelledby="checkout-summary-title">
        <h2
          id="checkout-summary-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Resumo do pedido
        </h2>

        <ul className="mt-4 divide-y divide-border border-y border-border">
          {cart.items.map((item) => (
            <li
              key={item.id}
              className="grid grid-cols-[64px_1fr_auto] items-center gap-4 py-4"
            >
              <Link
                className="relative block aspect-4/5 overflow-hidden rounded-md bg-foreground/5"
                href={`/produto/${item.productSlug}`}
              >
                {item.imageUrl ? (
                  <Image
                    className="object-contain"
                    src={publicUploadUrl(item.imageUrl)}
                    alt={item.productName}
                    fill
                    sizes="64px"
                  />
                ) : null}
              </Link>

              <div className="min-w-0">
                <p className="text-[0.68rem] uppercase tracking-[0.12em]">
                  {item.productName}
                </p>
                <p className="mt-1 text-xs text-foreground-muted">
                  {variantLabel(item.size, item.colorName)} ·{" "}
                  {item.quantity} {item.quantity === 1 ? "unidade" : "unidades"}
                </p>
              </div>

              <p className="text-sm">{formatPrice(item.lineTotalCents)}</p>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-baseline justify-between gap-4">
          <span className="text-[0.65rem] uppercase tracking-[0.16em] text-foreground-muted">
            Total
          </span>
          <span className="text-lg">{formatPrice(cart.totalCents)}</span>
        </div>
      </section>

      <section aria-labelledby="checkout-payment-title">
        <h2
          id="checkout-payment-title"
          className="mb-4 text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Pagamento
        </h2>

        <PaymentForm
          provider={provider}
          busy={busy}
          submitLabel="Pagar agora"
          onSubmit={pay}
        />
      </section>

      <Link
        className="text-center text-xs uppercase tracking-[0.14em] text-foreground-muted underline underline-offset-4 hover:text-foreground"
        href="/carrinho"
      >
        Voltar ao carrinho
      </Link>
    </div>
  );
}
