"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { solveChallengeProof } from "../../lib/pow";
import styles from "../AuthForm/auth-form.module.css";
import { linkButtonClasses, postJson, textLinkClasses } from "./client";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Informe seu e-mail.");
      return;
    }

    setBusy(true);

    try {
      let result = await postJson(
        "/api/auth/forgot-password",
        { email: email.trim() },
        "Não foi possível enviar as instruções.",
      );

      if (!result.ok && result.status === 428) {
        const proof = await solveChallengeProof("forgot_password");

        result = await postJson(
          "/api/auth/forgot-password",
          { email: email.trim(), ...proof },
          "Não foi possível enviar as instruções.",
        );
      }

      if (result.ok) {
        setSent(result.message);
        setEmail("");
      } else {
        setError(result.message);
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Não foi possível concluir a verificação.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-5">
        <p aria-live="polite">{sent}</p>
        <Link className={linkButtonClasses} href="/entrar">
          Voltar para entrar
        </Link>
      </div>
    );
  }

  return (
    <form
      className="mx-auto flex w-full max-w-sm flex-col gap-4 text-left"
      onSubmit={submit}
      noValidate
    >
      <p className="text-xs leading-relaxed text-foreground-muted">
        Informe seu e-mail. Enviaremos um link para você criar uma nova senha.
      </p>
      <div className={styles.field} data-invalid={Boolean(error)}>
        <input
          id="forgot-email"
          className={styles.input}
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder=" "
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(error)}
          required
        />
        <label className={styles.label} htmlFor="forgot-email">
          E-mail
        </label>
      </div>
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}
      <button className={linkButtonClasses} type="submit" disabled={busy}>
        {busy ? "Enviando..." : "Enviar link"}
      </button>
      <p className="text-center text-xs text-foreground-muted">
        <Link className={textLinkClasses} href="/entrar">
          Lembrei minha senha
        </Link>
      </p>
    </form>
  );
}
