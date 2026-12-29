"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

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
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<{
    code: string;
    discountCents: number;
    totalCents: number;
  } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const idempotencyKey = useRef<string>(newKey());
  const [buyNow, setBuyNow] = useState<string | null>(null);
  const [paramsReady, setParamsReady] = useState(false);

  useEffect(() => {
    setBuyNow(new URLSearchParams(window.location.search).get("buyNow"));
    setParamsReady(true);
  }, []);

  useEffect(() => {
    if (!paramsReady) return;

    if (status === "anonymous") {
      const next = buyNow
        ? `/checkout?buyNow=${encodeURIComponent(buyNow)}`
        : "/checkout";
      router.replace(`/entrar?next=${encodeURIComponent(next)}`);
      return;
    }

    if (status !== "authenticated") return;

    let cancelled = false;

    Promise.all([
      apiFetch<CartView>(
        buyNow ? `/cart/buy-now/${encodeURIComponent(buyNow)}` : "/cart",
      ),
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
  }, [status, router, buyNow, paramsReady]);

  async function applyCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const code = couponInput.trim();
    if (!code || couponBusy) return;

    setCouponBusy(true);
    setCouponError(null);

    try {
      const result = await apiFetch<{
        code: string;
        discountCents: number;
        totalCents: number;
      }>("/orders/coupon-preview", {
        method: "POST",
        body: { code, ...(buyNow ? { buyNowVariantId: buyNow } : {}) },
      });
      setCoupon(result);
      setCouponInput("");
    } catch (caught) {
      setCoupon(null);
      setCouponError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível aplicar o cupom.",
      );
    } finally {
      setCouponBusy(false);
    }
  }

  async function pay(input: { method: PaymentMethod; card?: unknown }) {
    if (busy) return;

    setBusy(true);

    try {
      const result = await checkoutOrder(
        {
          method: input.method,
          ...(input.card ? { card: input.card } : {}),
          ...(coupon ? { couponCode: coupon.code } : {}),
          ...(buyNow ? { buyNowVariantId: buyNow } : {}),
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

  if (!paramsReady || status !== "authenticated" || !cart) {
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

        <div className="mt-5 border-t border-border pt-4">
          <label
            className="mb-1 block text-[0.58rem] uppercase tracking-[0.18em] text-foreground-muted"
            htmlFor="checkout-coupon"
          >
            Cupom de desconto
          </label>
          {coupon ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                Cupom <strong>{coupon.code}</strong> aplicado
              </span>
              <button
                className="cursor-pointer text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted underline underline-offset-4 hover:text-foreground"
                type="button"
                onClick={() => {
                  setCoupon(null);
                  setCouponError(null);
                }}
              >
                Remover
              </button>
            </div>
          ) : (
            <form className="flex gap-2" onSubmit={applyCoupon}>
              <input
                id="checkout-coupon"
                className="min-h-10 min-w-0 flex-1 rounded-sm border border-border bg-transparent px-3 text-sm uppercase text-foreground outline-none transition-colors focus:border-foreground"
                value={couponInput}
                maxLength={40}
                placeholder="Digite o código"
                onChange={(event) => setCouponInput(event.target.value)}
              />
              <button
                className="flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-foreground bg-transparent px-4 text-[0.6rem] uppercase tracking-[0.16em] text-foreground transition-colors hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:opacity-40"
                type="submit"
                disabled={couponBusy || couponInput.trim().length < 3}
              >
                {couponBusy ? "Aplicando..." : "Aplicar"}
              </button>
            </form>
          )}
          {couponError ? (
            <p className="mt-2 text-xs text-red-600" role="alert">
              {couponError}
            </p>
          ) : null}
        </div>

        <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
          {coupon ? (
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-foreground-muted">
                Desconto ({coupon.code})
              </span>
              <span>-{formatPrice(coupon.discountCents)}</span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[0.65rem] uppercase tracking-[0.16em] text-foreground-muted">
              Total
            </span>
            <span className="text-lg">
              {formatPrice(coupon ? coupon.totalCents : cart.totalCents)}
            </span>
          </div>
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
        href={buyNow ? "/" : "/carrinho"}
      >
        {buyNow ? "Voltar às compras" : "Voltar ao carrinho"}
      </Link>
    </div>
  );
}
