"use client";

import { IconBrandWhatsapp } from "@tabler/icons-react";
import { useEffect, useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";
import type { AdminSettings } from "../../lib/returns";
import { notifyError, notifySuccess } from "../../lib/toast";

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.6rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

/** Admin account setting: optional WhatsApp shown on rejection messages. */
export default function AdminWhatsappCard() {
  const [phone, setPhone] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    apiFetch<AdminSettings>("/admin/settings")
      .then((result) => {
        if (cancelled) return;
        setPhone(result.whatsappPhone ?? "");
        setLink(result.whatsappUrl ?? null);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          notifyError(errorText(caught, "Não foi possível carregar o WhatsApp."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);

    try {
      const trimmed = phone.trim();
      const result = await apiFetch<AdminSettings>("/admin/settings", {
        method: "PATCH",
        body: { whatsappPhone: trimmed === "" ? null : trimmed },
      });
      setPhone(result.whatsappPhone ?? "");
      setLink(result.whatsappUrl ?? null);
      notifySuccess(
        result.whatsappPhone
          ? "WhatsApp de atendimento salvo."
          : "WhatsApp removido das mensagens de recusa.",
      );
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível salvar o WhatsApp."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="admin-whatsapp-title"
      className="mb-10 border-b border-border pb-8"
    >
      <h2
        id="admin-whatsapp-title"
        className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.18em]"
      >
        <IconBrandWhatsapp className="size-4" stroke={1.75} aria-hidden="true" />
        WhatsApp da loja
      </h2>
      <p className="mt-2 max-w-xl text-xs leading-relaxed text-foreground-muted">
        Opcional. Quando preenchido, a mensagem de recusa no chat do pedido
        mostra o botão de WhatsApp para o cliente contestar. Deixe vazio para
        não mostrar o botão. Use DDI + DDD + número, por exemplo +55 11
        91234-5678.
      </p>

      {loading ? (
        <p className="mt-4 text-xs text-foreground-muted">Carregando...</p>
      ) : (
        <form
          className="mt-4 flex max-w-md flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={save}
          noValidate
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor="admin-whatsapp-phone"
              className="mb-1 block text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted"
            >
              Número do WhatsApp
            </label>
            <input
              id="admin-whatsapp-phone"
              className={inputClass}
              inputMode="tel"
              maxLength={30}
              placeholder="+55 11 91234-5678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <button className={primaryButton} type="submit" disabled={busy}>
            {busy ? "Salvando..." : "Salvar"}
          </button>
        </form>
      )}

      {link ? (
        <p className="mt-3 text-xs text-foreground-muted">
          Link usado nas mensagens:{" "}
          <a
            className="break-all text-foreground underline underline-offset-4"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
          >
            {link}
          </a>
        </p>
      ) : null}
    </section>
  );
}
