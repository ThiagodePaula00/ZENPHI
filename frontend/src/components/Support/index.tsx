"use client";

import { IconBrandInstagram, IconBrandTiktok } from "@tabler/icons-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";

const supportLinks = [
  { label: "Fale conosco", href: "/suporte#fale-conosco" },
  { label: "Dúvidas frequentes", href: "/suporte#duvidas" },
  { label: "Entregas e frete", href: "/suporte#entregas" },
  { label: "Opções de pagamento", href: "/suporte#pagamento" },
  { label: "Troca e devolução", href: "/suporte#trocas" },
];

export default function Support() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  async function handleNewsletterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setMessage(null);

    try {
      const result = await apiFetch<{ message: string }>(
        "/newsletter/subscribe",
        { method: "POST", body: { email: email.trim() } },
      );
      setMessage({ tone: "ok", text: result.message });
      setEmail("");
    } catch (caught) {
      setMessage({
        tone: "error",
        text:
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível concluir a inscrição.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="suporte"
      className="-mx-[clamp(24px,8vw,153px)]"
      aria-label="Suporte e novidades"
    >
      <div
        id="newsletter"
        className="grid gap-8 bg-foreground/4 px-[clamp(24px,8vw,153px)] py-12 md:grid-cols-[1fr_auto] md:items-center md:gap-12 md:py-14"
      >
        <div>
          <h2 className="text-2xl md:text-3xl">
            Novidades no seu ritmo.
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-foreground-muted">
            Receba histórias, lançamentos e novidades da ZENϕ diretamente no
            seu e-mail.
          </p>
        </div>

        <form
          className="w-full md:w-[min(34rem,42vw)]"
          onSubmit={handleNewsletterSubmit}
        >
          <div className="flex flex-col gap-2 min-[680px]:flex-row">
            <label className="sr-only" htmlFor="newsletter-email">
              Seu e-mail
            </label>
            <input
              id="newsletter-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Digite seu e-mail"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 min-w-0 flex-1 rounded-sm border border-foreground/30 bg-background px-4 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-12 cursor-pointer rounded-sm border border-foreground bg-foreground px-6 text-xs uppercase tracking-[0.16em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Enviando..." : "Cadastrar"}
            </button>
          </div>
          <p
            className={`mt-2 min-h-5 text-xs ${
              message?.tone === "error"
                ? "text-red-600"
                : "text-foreground-muted"
            }`}
            aria-live="polite"
          >
            {message ? message.text : " "}
          </p>
        </form>
      </div>

      <div className="bg-dark-surface px-[clamp(24px,8vw,153px)] py-12 text-white md:py-14">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.3fr)_minmax(12rem,0.7fr)] md:gap-16">
          <div>
            <h2 className="mb-6 text-[0.68rem] uppercase tracking-[0.2em] text-white/60">
              Suporte
            </h2>
            <nav aria-label="Ajuda e suporte">
              <ul className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                {supportLinks.map((link) => (
                  <li key={link.href}>
                    <Link
                      className="text-white/85 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                      href={link.href}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div>
            <h2 className="mb-6 text-[0.68rem] uppercase tracking-[0.2em] text-white/60">
              Siga-nos
            </h2>
            <div className="flex gap-3">
              <a
                data-press-feedback
                className="grid size-11 place-items-center rounded-full border border-white/30 text-white transition-colors hover:border-white hover:bg-white hover:text-[#101214] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                href="https://www.instagram.com/"
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram da ZENϕ"
              >
                <IconBrandInstagram size={21} stroke={1.6} aria-hidden="true" />
              </a>
              <a
                data-press-feedback
                className="grid size-11 place-items-center rounded-full border border-white/30 text-white transition-colors hover:border-white hover:bg-white hover:text-[#101214] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                href="https://www.tiktok.com/"
                target="_blank"
                rel="noreferrer"
                aria-label="TikTok da ZENϕ"
              >
                <IconBrandTiktok size={20} stroke={1.6} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
