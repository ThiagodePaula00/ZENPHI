"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { setBagCount } from "../../lib/bag";
import { sizeLabel } from "../../lib/catalog";
import { notifyError } from "../../lib/toast";
import { useProductColor } from "../ProductColor";
import type { ProductVariantOption } from "../ProductColor";

type ProductPurchaseProps = {
  productId: string;
  variants: ProductVariantOption[];
};

type CartResponse = {
  itemCount: number;
};

export default function ProductPurchase({
  productId,
  variants,
}: ProductPurchaseProps) {
  const shared = useProductColor();
  const pathname = usePathname();
  const router = useRouter();
  const { status, user } = useAuth();
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [alertEmailInput, setAlertEmailInput] = useState<string | null>(null);
  const alertEmail = alertEmailInput ?? user?.email ?? "";
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertMessage, setAlertMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!shared) {
    throw new Error("ProductPurchase precisa de ProductColorProvider.");
  }

  const {
    size,
    sizes,
    colors,
    selected,
    pickSize,
    setColorName,
    colorName,
  } = shared;

  const stock = selected?.stockQuantity ?? 0;
  const available = selected !== null;
  const anyStock = variants.some((variant) => variant.stockQuantity > 0);

  const stockLabel = !available
    ? "Esgotado neste tamanho"
    : stock <= 3
      ? `Últimas ${stock} unidades`
      : "Em estoque";

  function requireLogin(): boolean {
    if (status === "authenticated") return true;

    router.push(`/entrar?next=${encodeURIComponent(pathname)}`);
    return false;
  }

  async function add() {
    if (!available || !selected || busy) return;

    if (!requireLogin()) return;

    setBusy(true);

    try {
      const cart = await apiFetch<CartResponse>("/cart/items", {
        method: "POST",
        body: { variantId: selected.id, quantity: 1 },
      });

      setBagCount(cart.itemCount);
      setAdded(true);

      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setAdded(false), 1800);
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível adicionar ao carrinho.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function requestStockAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (alertBusy || !alertEmail.trim()) return;

    setAlertBusy(true);
    setAlertMessage(null);

    try {
      const result = await apiFetch<{ message: string }>(
        "/newsletter/stock-alerts",
        { method: "POST", body: { productId, email: alertEmail.trim() } },
      );
      setAlertMessage({ tone: "ok", text: result.message });
    } catch (caught) {
      setAlertMessage({
        tone: "error",
        text:
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível salvar seu aviso.",
      });
    } finally {
      setAlertBusy(false);
    }
  }

  async function buyNow() {
    if (!available || !selected || busy || buying) return;

    if (!requireLogin()) return;

    setBuying(true);

    try {
      const cart = await apiFetch<CartResponse>("/cart/items", {
        method: "POST",
        body: { variantId: selected.id, quantity: 1 },
      });

      setBagCount(cart.itemCount);
      router.push("/checkout");
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível iniciar a compra.",
      );
    } finally {
      setBuying(false);
    }
  }

  const buttonLabel = !available
    ? "Indisponível"
    : added
      ? "Adicionado ✓"
      : "Adicionar ao carrinho";

  return (
    <div className="mt-8">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
            Tamanho
          </span>
          <span className="text-[0.62rem] uppercase tracking-[0.14em]">
            {size ? sizeLabel(size) : "—"}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {sizes.map((item) => {
            const inStock = variants.some(
              (variant) =>
                variant.size === item && variant.stockQuantity > 0,
            );
            const isActive = item === size;

            return (
              <button
                key={item}
                className={`grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-sm border px-2 text-[0.65rem] uppercase tracking-widest whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  isActive
                    ? "border-foreground bg-foreground text-background"
                    : "border-border"
                } ${inStock ? "" : "cursor-not-allowed line-through opacity-40"}`}
                type="button"
                aria-pressed={isActive}
                aria-disabled={!inStock}
                onClick={() => {
                  pickSize(item);
                  setAdded(false);
                }}
              >
                {sizeLabel(item)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6">
        <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
          Cor
        </span>

        <div className="mt-3 flex flex-wrap gap-3">
          {colors.map((variant) => {
            const isActive = variant.colorName === colorName;
            const inStock = variant.stockQuantity > 0;

            return (
              <button
                key={variant.id}
                className={`flex cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-1.5 text-[0.62rem] uppercase tracking-[0.12em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  isActive ? "border-foreground" : "border-border"
                } ${inStock ? "" : "line-through opacity-40"}`}
                type="button"
                aria-pressed={isActive}
                aria-disabled={!inStock}
                aria-label={`Cor ${variant.colorName}`}
                onClick={() => {
                  setColorName(variant.colorName);
                  setAdded(false);
                }}
              >
                <span
                  className="size-3.5 rounded-full border border-border"
                  style={{ backgroundColor: variant.colorHex ?? "transparent" }}
                  aria-hidden="true"
                />
                {variant.colorName}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-6 text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted">
        {stockLabel}
      </p>

      {!anyStock ? (
        <form
          className="mt-4 flex flex-col gap-2 rounded-sm border border-border p-4"
          onSubmit={(event) => void requestStockAlert(event)}
        >
          <p className="text-xs leading-5 text-foreground-muted">
            Este produto está esgotado. Deixe seu e-mail para avisarmos quando
            voltar ao estoque.
          </p>
          <label className="sr-only" htmlFor={`stock-alert-${productId}`}>
            Seu e-mail
          </label>
          <input
            id={`stock-alert-${productId}`}
            type="email"
            autoComplete="email"
            placeholder="Digite seu e-mail"
            required
            value={alertEmail}
            onChange={(event) => setAlertEmailInput(event.target.value)}
            className="h-11 min-w-0 rounded-sm border border-foreground/30 bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground"
          />
          <button
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-foreground bg-background px-5 text-[0.64rem] uppercase tracking-[0.2em] text-foreground transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
            type="submit"
            disabled={alertBusy}
          >
            {alertBusy ? "Enviando..." : "Avise-me quando voltar"}
          </button>
          {alertMessage ? (
            <p
              className={`text-xs ${
                alertMessage.tone === "error"
                  ? "text-red-600"
                  : "text-foreground-muted"
              }`}
              aria-live="polite"
            >
              {alertMessage.text}
            </p>
          ) : null}
        </form>
      ) : null}

      <button
        className="mt-4 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-30"
        type="button"
        disabled={!available || busy}
        onClick={add}
      >
        {busy ? "Aguarde..." : buttonLabel}
      </button>

      <button
        className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-background px-5 text-[0.64rem] uppercase tracking-[0.2em] text-foreground transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-30"
        type="button"
        disabled={!available || buying || busy}
        onClick={() => void buyNow()}
      >
        {buying ? "Aguarde..." : "Comprar agora"}
      </button>
    </div>
  );
}
