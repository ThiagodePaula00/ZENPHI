"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import { formatOrderDate } from "../../lib/orders";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";

type CouponDiscountType = "percent" | "fixed";

type Coupon = {
  id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderCents: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

const labelClass =
  "mb-1 block text-[0.58rem] uppercase tracking-[0.18em] text-foreground-muted";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function centsFromInput(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isFinite(number) ? Math.round(number * 100) : 0;
}

function discountLabel(coupon: Coupon): string {
  return coupon.discountType === "percent"
    ? `${coupon.discountValue}% de desconto`
    : `${formatPrice(coupon.discountValue)} de desconto`;
}

function couponState(coupon: Coupon): string {
  if (!coupon.isActive) return "Inativo";
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
    return "Expirado";
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return "Esgotado";
  }
  return "Ativo";
}

export default function CouponsTab() {
  const [items, setItems] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await apiFetch<{ items: Coupon[] }>("/admin/coupons");
      setItems(response.items);
    } catch (caught) {
      const text = errorText(caught, "Não foi possível carregar os cupons.");
      setError(text);
      notifyError(text);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    const trimmedCode = code.trim().toUpperCase();
    if (trimmedCode.length < 3) {
      notifyError("Informe um código com pelo menos 3 caracteres.");
      return;
    }

    const value =
      discountType === "percent"
        ? Number(discountValue.trim().replace(",", "."))
        : centsFromInput(discountValue);

    if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
      notifyError(
        discountType === "percent"
          ? "Informe um percentual entre 1 e 100."
          : "Informe um valor de desconto maior que zero.",
      );
      return;
    }

    if (discountType === "percent" && value > 100) {
      notifyError("O percentual deve ser de no máximo 100.");
      return;
    }

    const maxUsesNumber = maxUses.trim() ? Number(maxUses) : null;
    if (
      maxUsesNumber !== null &&
      (!Number.isInteger(maxUsesNumber) || maxUsesNumber < 1)
    ) {
      notifyError("Limite de usos inválido.");
      return;
    }

    setSaving(true);

    try {
      await apiFetch("/admin/coupons", {
        method: "POST",
        body: {
          code: trimmedCode,
          discountType,
          discountValue: value,
          minOrderCents: minOrder.trim() ? centsFromInput(minOrder) : 0,
          maxUses: maxUsesNumber,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
          isActive: true,
        },
      });
      setCode("");
      setDiscountValue("");
      setMinOrder("");
      setMaxUses("");
      setExpiresAt("");
      notifySuccess("Cupom criado.");
      await load();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível criar o cupom."));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(coupon: Coupon) {
    try {
      await apiFetch(`/admin/coupons/${coupon.id}`, {
        method: "PATCH",
        body: { isActive: !coupon.isActive },
      });
      notifySuccess(coupon.isActive ? "Cupom desativado." : "Cupom reativado.");
      await load();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível atualizar o cupom."));
    }
  }

  async function send(coupon: Coupon) {
    if (sendingId) return;

    const confirmed = await notifyConfirm(
      `Enviar o cupom ${coupon.code} para todos os inscritos ativos da newsletter?`,
      { confirmLabel: "Enviar", cancelLabel: "Cancelar" },
    );

    if (!confirmed) return;

    setSendingId(coupon.id);

    try {
      const result = await apiFetch<{ recipients: number }>(
        `/admin/coupons/${coupon.id}/send`,
        { method: "POST", body: {} },
      );

      if (result.recipients > 0) {
        notifySuccess(
          `Cupom enviado para ${result.recipients} inscrito(s) da newsletter.`,
        );
      } else {
        notifySuccess("Nenhum inscrito ativo na newsletter para receber o cupom.");
      }
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível enviar o cupom."));
    } finally {
      setSendingId(null);
    }
  }

  return (
    <section aria-labelledby="admin-coupons-title" className="flex flex-col gap-8">
      <div>
        <h2
          id="admin-coupons-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Cupons de desconto
        </h2>
        <p className="mt-2 text-xs text-foreground-muted">
          Crie códigos de desconto e envie por e-mail para os inscritos da
          newsletter. Os clientes aplicam o cupom no checkout.
        </p>
      </div>

      <form
        className="grid gap-4 rounded-sm border border-border p-4 sm:grid-cols-2"
        onSubmit={create}
        noValidate
      >
        <div>
          <label className={labelClass} htmlFor="admin-coupon-code">
            Código
          </label>
          <input
            id="admin-coupon-code"
            className={`${inputClass} uppercase`}
            value={code}
            maxLength={40}
            placeholder="BEMVINDO10"
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        <div>
          <span className={labelClass}>Tipo de desconto</span>
          <div className="relative grid grid-cols-2 gap-1 rounded-sm border border-border p-1">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.375rem)] rounded-sm bg-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                discountType === "fixed"
                  ? "translate-x-[calc(100%+0.25rem)]"
                  : "translate-x-0"
              }`}
            />
            {(
              [
                { value: "percent", label: "Percentual" },
                { value: "fixed", label: "Valor fixo" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                className={`relative z-10 min-h-8 cursor-pointer rounded-sm text-[0.58rem] uppercase tracking-[0.12em] transition-colors duration-300 ${
                  discountType === option.value
                    ? "text-background"
                    : "text-foreground-muted hover:text-foreground"
                }`}
                type="button"
                aria-pressed={discountType === option.value}
                onClick={() => setDiscountType(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-coupon-value">
            {discountType === "percent" ? "Desconto (%)" : "Desconto (R$)"}
          </label>
          <input
            id="admin-coupon-value"
            className={inputClass}
            inputMode="decimal"
            value={discountValue}
            placeholder={discountType === "percent" ? "10" : "19.90"}
            onChange={(event) => setDiscountValue(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-coupon-min">
            Compra mínima (R$)
          </label>
          <input
            id="admin-coupon-min"
            className={inputClass}
            inputMode="decimal"
            value={minOrder}
            placeholder="0.00"
            onChange={(event) => setMinOrder(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-coupon-max">
            Limite de usos
          </label>
          <input
            id="admin-coupon-max"
            className={inputClass}
            type="number"
            min={1}
            step={1}
            value={maxUses}
            placeholder="ilimitado"
            onChange={(event) => setMaxUses(event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-coupon-expires">
            Validade (opcional)
          </label>
          <input
            id="admin-coupon-expires"
            className={inputClass}
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <button className={primaryButton} type="submit" disabled={saving}>
            {saving ? "Salvando..." : "Criar cupom"}
          </button>
        </div>
      </form>

      <div className="divide-y divide-border border-y border-border">
        {loading ? (
          <p className="py-10 text-center text-sm text-foreground-muted">
            Carregando cupons...
          </p>
        ) : error ? (
          <p className="py-10 text-center text-sm text-foreground-muted">
            {error}
          </p>
        ) : items.length > 0 ? (
          items.map((coupon) => (
            <div
              key={coupon.id}
              className="flex flex-wrap items-center gap-3 py-4 sm:gap-4"
            >
              <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                <p className="text-sm font-medium tracking-[0.08em]">
                  {coupon.code}
                </p>
                <p className="mt-1 text-xs text-foreground-muted">
                  {discountLabel(coupon)} ·{" "}
                  {coupon.minOrderCents > 0
                    ? `mín. ${formatPrice(coupon.minOrderCents)}`
                    : "sem mínimo"}{" "}
                  · usos {coupon.usedCount}
                  {coupon.maxUses !== null ? `/${coupon.maxUses}` : ""}
                  {coupon.expiresAt
                    ? ` · até ${formatOrderDate(coupon.expiresAt)}`
                    : ""}
                </p>
              </div>
              <span className="rounded-sm border border-border px-2 py-1 text-[0.58rem] uppercase tracking-[0.16em]">
                {couponState(coupon)}
              </span>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <button
                  className={`${outlineButton} flex-1 sm:flex-none`}
                  type="button"
                  onClick={() => void toggle(coupon)}
                >
                  {coupon.isActive ? "Desativar" : "Reativar"}
                </button>
                <button
                  className={`${outlineButton} flex-1 sm:flex-none`}
                  type="button"
                  disabled={sendingId === coupon.id || !coupon.isActive}
                  onClick={() => void send(coupon)}
                >
                  {sendingId === coupon.id ? "Enviando..." : "Enviar por e-mail"}
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="py-10 text-center text-sm text-foreground-muted">
            Nenhum cupom criado.
          </p>
        )}
      </div>
    </section>
  );
}
