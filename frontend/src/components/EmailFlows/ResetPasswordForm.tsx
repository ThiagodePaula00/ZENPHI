"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import styles from "../AuthForm/auth-form.module.css";
import {
  linkButtonClasses,
  postJson,
  textLinkClasses,
  useHashParams,
} from "./client";

function passwordIssue(password: string): string | null {
  if (password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (password.length > 128) return "A senha pode ter no máximo 128 caracteres.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) {
    return "A senha precisa ter letras minúsculas e maiúsculas.";
  }
  if (!/[0-9]/.test(password)) return "A senha precisa ter pelo menos um número.";
  if (!/[^A-Za-z0-9]/.test(password)) {
    return "A senha precisa ter pelo menos um caractere especial.";
  }

  return null;
}

export default function ResetPasswordForm() {
  const token = useHashParams().get("token");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!token) return;

    const issue = passwordIssue(newPassword);

    if (issue) {
      setError(issue);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("As senhas não são iguais.");
      return;
    }

    setBusy(true);

    try {
      const result = await postJson(
        "/api/auth/reset-password",
        { token, newPassword },
        "Não foi possível redefinir a senha.",
      );

      if (result.ok) {
        setDone(result.message);
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setError(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="flex flex-col items-center gap-5">
        <p>Link inválido ou expirado.</p>
        <Link className={textLinkClasses} href="/recuperar-senha">
          Pedir um novo link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col items-center gap-5">
        <p aria-live="polite">{done}</p>
        <Link className={linkButtonClasses} href="/entrar">
          Entrar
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
        Use 8 ou mais caracteres, com letras maiúsculas e minúsculas, número e
        caractere especial.
      </p>
      <div className={styles.field}>
        <input
          id="reset-password"
          className={styles.input}
          type="password"
          autoComplete="new-password"
          maxLength={128}
          placeholder=" "
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          aria-invalid={Boolean(error)}
          required
        />
        <label className={styles.label} htmlFor="reset-password">
          Nova senha
        </label>
      </div>
      <div className={styles.field}>
        <input
          id="reset-password-confirm"
          className={styles.input}
          type="password"
          autoComplete="new-password"
          maxLength={128}
          placeholder=" "
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          aria-invalid={Boolean(error)}
          required
        />
        <label className={styles.label} htmlFor="reset-password-confirm">
          Confirmar nova senha
        </label>
      </div>
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className={linkButtonClasses}
        type="submit"
        disabled={busy}
      >
        {busy ? "Salvando..." : "Definir nova senha"}
      </button>
    </form>
  );
}
