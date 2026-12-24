"use client";

import { useState, type FormEvent } from "react";
import {
  IconBarcode,
  IconCreditCard,
} from "@tabler/icons-react";

import type { PaymentMethod } from "../../lib/orders";

export type CardInput = {
  number: string;
  holderName: string;
  expMonth: number;
  expYear: number;
  cvv: string;
};

type PaymentFormProps = {
  provider: string;
  busy: boolean;
  submitLabel: string;
  defaultMethod?: PaymentMethod;
  onSubmit: (input: {
    method: PaymentMethod;
    card?: CardInput;
  }) => void | Promise<void>;
};

const METHODS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "card", label: "Cartão de crédito", hint: "Aprovação na hora" },
  { value: "pix", label: "Pix", hint: "Código na hora do pedido" },
  { value: "boleto", label: "Boleto", hint: "Compensação em até 2 dias úteis" },
];

function PixIcon(props: React.ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M5.283 18.36a3.505 3.505 0 0 0 2.493-1.032l3.6-3.6a.684.684 0 0 1 .946 0l3.613 3.613a3.504 3.504 0 0 0 2.493 1.032h.71l-4.56 4.56a3.647 3.647 0 0 1-5.156 0L4.85 18.36ZM18.428 5.627a3.505 3.505 0 0 0-2.493 1.032l-3.613 3.614a.67.67 0 0 1-.946 0l-3.6-3.6A3.505 3.505 0 0 0 5.283 5.64h-.434l4.573-4.572a3.646 3.646 0 0 1 5.156 0l4.559 4.559ZM1.068 9.422 3.79 6.699h1.492a2.483 2.483 0 0 1 1.744.722l3.6 3.6a1.73 1.73 0 0 0 2.443 0l3.614-3.613a2.482 2.482 0 0 1 1.744-.723h1.767l2.737 2.737a3.646 3.646 0 0 1 0 5.156l-2.736 2.736h-1.768a2.482 2.482 0 0 1-1.744-.722l-3.613-3.613a1.77 1.77 0 0 0-2.444 0l-3.6 3.6a2.483 2.483 0 0 1-1.744.722H3.791l-2.723-2.723a3.646 3.646 0 0 1 0-5.156" />
    </svg>
  );
}

const inputClass =
  "min-h-11 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";
const labelClass =
  "mb-1 block text-[0.58rem] uppercase tracking-[0.18em] text-foreground-muted";

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function luhnValid(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;

  let sum = 0;
  let double = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = digits.charCodeAt(index) - 48;

    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }

    sum += digit;
    double = !double;
  }

  return sum % 10 === 0;
}

function maskCard(value: string): string {
  return onlyDigits(value)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

function maskExpiry(value: string): string {
  const digits = onlyDigits(value).slice(0, 4);

  if (digits.length <= 2) return digits;

  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function parseExpiry(value: string): { month: number; year: number } | null {
  const match = /^(\d{2})\/(\d{2}|\d{4})$/.exec(value.trim());

  if (!match) return null;

  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const year = match[2].length === 2 ? 2000 + rawYear : rawYear;

  if (month < 1 || month > 12 || year < 2024 || year > 2100) return null;

  const now = new Date();

  if (
    year < now.getFullYear() ||
    (year === now.getFullYear() && month < now.getMonth() + 1)
  ) {
    return null;
  }

  return { month, year };
}

export default function PaymentForm({
  provider,
  busy,
  submitLabel,
  defaultMethod = "card",
  onSubmit,
}: PaymentFormProps) {
  const [method, setMethod] = useState<PaymentMethod>(defaultMethod);
  const [number, setNumber] = useState("");
  const [holderName, setHolderName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [error, setError] = useState<string | null>(null);

  const simulated = provider === "simulated";
  const needsCard = method === "card" && simulated;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setError(null);

    if (!needsCard) {
      void onSubmit({ method });
      return;
    }

    const digits = onlyDigits(number);

    if (!luhnValid(digits)) {
      setError("Confira o número do cartão.");
      return;
    }

    if (holderName.trim().length < 2) {
      setError("Informe o nome impresso no cartão.");
      return;
    }

    const parsedExpiry = parseExpiry(expiry);

    if (!parsedExpiry) {
      setError("Informe uma validade futura no formato MM/AA.");
      return;
    }

    if (!/^\d{3,4}$/.test(cvv)) {
      setError("Informe o código de segurança do cartão.");
      return;
    }

    void onSubmit({
      method,
      card: {
        number: digits,
        holderName: holderName.trim(),
        expMonth: parsedExpiry.month,
        expYear: parsedExpiry.year,
        cvv,
      },
    });
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
      <fieldset>
        <legend className={labelClass}>Método de pagamento</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {METHODS.map((item) => {
            const active = item.value === method;
            const MethodIcon = item.value === "card" ? IconCreditCard : IconBarcode;

            return (
              <button
                key={item.value}
                className={`cursor-pointer rounded-sm border px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-foreground hover:border-foreground"
                }`}
                type="button"
                aria-pressed={active}
                disabled={busy}
                onClick={() => {
                  setMethod(item.value);
                  setError(null);
                }}
              >
                <span className="flex items-start gap-2.5">
                  {item.value === "pix" ? (
                    <PixIcon className="mt-0.5 size-5 shrink-0" />
                  ) : (
                    <MethodIcon
                      className="mt-0.5 size-5 shrink-0"
                      stroke={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    <span className="block text-[0.64rem] uppercase tracking-[0.14em]">
                      {item.label}
                    </span>
                    <span
                      className={`mt-1 block text-[0.6rem] ${
                        active ? "text-background/70" : "text-foreground-muted"
                      }`}
                    >
                      {item.hint}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {method === "pix" ? (
        <p className="rounded-sm border border-border bg-foreground/5 px-3 py-2 text-xs text-foreground-muted">
          {simulated
            ? "Um código Pix de teste será gerado. Confirme o pagamento na página do pedido."
            : "O código Pix será gerado na página do pedido. O pedido é confirmado automaticamente após o pagamento."}
        </p>
      ) : null}

      {method === "boleto" ? (
        <p className="rounded-sm border border-border bg-foreground/5 px-3 py-2 text-xs text-foreground-muted">
          {simulated
            ? "Um código de boleto de teste será gerado. Confirme o pagamento na página do pedido."
            : "Você será direcionado ao Mercado Pago para gerar o boleto. O pedido é confirmado após a compensação."}
        </p>
      ) : null}

      {method === "card" && !simulated ? (
        <p className="rounded-sm border border-border bg-foreground/5 px-3 py-2 text-xs text-foreground-muted">
          Você será direcionado ao Mercado Pago para informar os dados do cartão.
          Os dados não passam por este site.
        </p>
      ) : null}

      {needsCard ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="payment-card-number">
              Número do cartão
            </label>
            <input
              id="payment-card-number"
              className={inputClass}
              value={number}
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="0000 0000 0000 0000"
              disabled={busy}
              onChange={(event) => setNumber(maskCard(event.target.value))}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="payment-card-holder">
              Nome impresso no cartão
            </label>
            <input
              id="payment-card-holder"
              className={inputClass}
              value={holderName}
              autoComplete="cc-name"
              maxLength={120}
              placeholder="Como aparece no cartão"
              disabled={busy}
              onChange={(event) => setHolderName(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="payment-card-expiry">
              Validade
            </label>
            <input
              id="payment-card-expiry"
              className={inputClass}
              value={expiry}
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="MM/AA"
              disabled={busy}
              onChange={(event) => setExpiry(maskExpiry(event.target.value))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="payment-card-cvv">
              Código de segurança
            </label>
            <input
              id="payment-card-cvv"
              className={inputClass}
              value={cvv}
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder="CVV"
              maxLength={4}
              disabled={busy}
              onChange={(event) => setCvv(onlyDigits(event.target.value).slice(0, 4))}
            />
          </div>
          <p className="text-[0.62rem] text-foreground-muted sm:col-span-2">
            Ambiente de teste: 4242 4242 4242 4242 aprova e 4000 0000 0000 0002
            recusa, qualquer validade futura e CVV.
          </p>
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-red-500" role="alert">
          {error}
        </p>
      ) : null}

      <button
        className="flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-30"
        type="submit"
        disabled={busy}
      >
        {busy ? "Enviando..." : submitLabel}
      </button>
    </form>
  );
}
