"use client";

import { useEffect, useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";
import { notifyError, notifySuccess } from "../../lib/toast";

type RestockVariant = {
  id: string;
  size: string;
  colorName: string;
  stockQuantity: number;
};

type RestockDetail = {
  id: string;
  name: string;
  variants: RestockVariant[];
};

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground";

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

export default function RestockPanel({
  productId,
  productName,
  onClose,
  onRestocked,
}: {
  productId: string;
  productName: string;
  onClose: () => void;
  onRestocked: () => void;
}) {
  const [detail, setDetail] = useState<RestockDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    apiFetch<RestockDetail>(`/admin/products/${productId}`)
      .then((response) => {
        if (cancelled) return;
        setDetail(response);
        setQuantities(
          Object.fromEntries(
            response.variants.map((variant) => [variant.id, ""]),
          ),
        );
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Não foi possível carregar o produto.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [productId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    const items = Object.entries(quantities).flatMap(([id, raw]) => {
      const quantity = Number(raw);

      return Number.isInteger(quantity) && quantity > 0
        ? [{ id, quantity }]
        : [];
    });

    if (items.length === 0) {
      notifyError("Informe a quantidade para repor.");
      return;
    }

    setBusy(true);

    try {
      const result = await apiFetch<{
        product: RestockDetail;
        notifiedAlerts: number;
      }>(`/admin/products/${productId}/restock`, {
        method: "POST",
        body: { items },
      });

      notifySuccess(
        result.notifiedAlerts > 0
          ? `Estoque reposto. ${result.notifiedAlerts} aviso(s) de reposição enviado(s) por e-mail.`
          : "Estoque reposto.",
      );
      onRestocked();
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível repor o estoque.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="rounded-sm border border-border p-4 sm:p-5"
      aria-labelledby="admin-restock-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            id="admin-restock-title"
            className="text-[0.68rem] uppercase tracking-[0.18em]"
          >
            Repor estoque
          </h3>
          <p className="mt-1 text-xs text-foreground-muted">{productName}</p>
        </div>
        <button className={outlineButton} type="button" onClick={onClose}>
          Fechar
        </button>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-foreground-muted">
          Carregando variantes...
        </p>
      ) : error || !detail ? (
        <p className="mt-4 text-xs text-red-600" role="alert">
          {error ?? "Produto não encontrado."}
        </p>
      ) : (
        <form className="mt-4 flex flex-col gap-4" onSubmit={submit} noValidate>
          <p className="text-xs text-foreground-muted">
            Informe quanto adicionar em cada variante. O valor é somado ao
            estoque atual.
          </p>

          <div className="flex flex-col gap-2">
            {detail.variants.map((variant) => (
              <div
                key={variant.id}
                className="grid gap-3 rounded-sm border border-border p-3 sm:grid-cols-[1fr_160px] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="text-[0.68rem] uppercase tracking-[0.12em]">
                    {variant.size.toUpperCase()} · {variant.colorName}
                  </p>
                  <p className="mt-1 text-xs text-foreground-muted">
                    Estoque atual: {variant.stockQuantity}
                  </p>
                </div>
                <label className="block">
                  <span className="sr-only">
                    Quantidade para repor {variant.colorName}{" "}
                    {variant.size.toUpperCase()}
                  </span>
                  <input
                    aria-label={`Quantidade para repor ${variant.colorName} ${variant.size.toUpperCase()}`}
                    className={inputClass}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1_000_000}
                    step={1}
                    placeholder="Quantidade a adicionar"
                    value={quantities[variant.id] ?? ""}
                    onChange={(event) =>
                      setQuantities((current) => ({
                        ...current,
                        [variant.id]: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button className={primaryButton} type="submit" disabled={busy}>
              {busy ? "Repondo..." : "Repor estoque"}
            </button>
            <button
              className={outlineButton}
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
