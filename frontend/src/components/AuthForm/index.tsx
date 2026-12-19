"use client";

import { IconCheck, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import {
  ApiError,
  login,
  register,
  safeNext,
  useAuth,
} from "../../lib/auth";
import { notifyError } from "../../lib/toast";
import styles from "./auth-form.module.css";

type AuthFormProps = {
  mode: "login" | "register";
};

const PASSWORD_RULES = [
  { label: "Pelo menos 8 caracteres", test: (value: string) => value.length >= 8 },
  { label: "Uma letra minúscula", test: (value: string) => /[a-z]/.test(value) },
  { label: "Uma letra maiúscula", test: (value: string) => /[A-Z]/.test(value) },
  { label: "Um número", test: (value: string) => /[0-9]/.test(value) },
  {
    label: "Um caractere especial",
    test: (value: string) => /[^A-Za-z0-9]/.test(value),
  },
] as const;

const STRENGTH_LEVELS = [
  { label: "Fraca", bar: "bg-red-500", text: "text-red-600 dark:text-red-400" },
  { label: "Razoável", bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" },
  { label: "Boa", bar: "bg-lime-500", text: "text-lime-700 dark:text-lime-400" },
  { label: "Forte", bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
] as const;

function passwordStrength(password: string, passed: number) {
  if (passed <= 2) return { level: STRENGTH_LEVELS[0], filled: passed > 0 ? 1 : 0 };
  if (passed === 3) return { level: STRENGTH_LEVELS[1], filled: 2 };
  if (passed === 4) return { level: STRENGTH_LEVELS[2], filled: 3 };

  // Above the minimum, length increases the strength.
  return {
    level: password.length >= 12 ? STRENGTH_LEVELS[3] : STRENGTH_LEVELS[2],
    filled: password.length >= 12 ? 4 : 3,
  };
}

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

type AuthField = "name" | "email" | "password" | "confirm";

function PasswordFeedback({ password }: { password: string }) {
  const results = PASSWORD_RULES.map((rule) => ({
    label: rule.label,
    passed: rule.test(password),
  }));
  const passed = results.filter((result) => result.passed).length;
  const strength = passwordStrength(password, passed);

  return (
    <div id="auth-password-help" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div
          className="flex flex-1 gap-1"
          role="presentation"
          aria-hidden="true"
        >
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
                index < strength.filled
                  ? strength.level.bar
                  : "bg-border"
              }`}
            />
          ))}
        </div>
        <span
          className={`w-16 text-right text-[0.6rem] uppercase tracking-[0.16em] ${
            password.length > 0 ? strength.level.text : "text-foreground-muted"
          }`}
          aria-live="polite"
        >
          {password.length > 0 ? strength.level.label : "Força"}
        </span>
      </div>
      <ul className="grid grid-cols-1 gap-1 text-xs leading-relaxed min-[420px]:grid-cols-2">
        {results.map((result) => (
          <li
            key={result.label}
            className={`flex items-center gap-1.5 transition-colors duration-200 ${
              result.passed ? "text-foreground" : "text-foreground-muted"
            }`}
          >
            {result.passed ? (
              <IconCheck
                className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                stroke={2.25}
                aria-hidden="true"
              />
            ) : (
              <IconX
                className="size-3.5 shrink-0 text-foreground-muted/70"
                stroke={2.25}
                aria-hidden="true"
              />
            )}
            <span>
              {result.label}
              <span className="sr-only">
                {result.passed ? ": atendido" : ": pendente"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const { status, user } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(false);
  const [invalidFields, setInvalidFields] = useState<Set<AuthField>>(
    () => new Set(),
  );

  const isRegister = mode === "register";

  function clearInvalidField(field: AuthField) {
    setInvalidFields((current) => {
      if (!current.has(field)) return current;

      const next = new Set(current);
      next.delete(field);
      return next;
    });
  }

  useEffect(() => {
    if (status === "authenticated" && user && !notice) {
      router.replace(next);
    }
  }, [status, user, next, router, notice]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvalidFields(new Set());

    if (isRegister) {
      if (name.trim().length === 0) {
        notifyError("Informe seu nome.");
        setInvalidFields(new Set(["name"]));
        return;
      }

      const issue = passwordIssue(password);

      if (issue) {
        notifyError(issue);
        setInvalidFields(new Set(["password"]));
        return;
      }

      if (password !== confirm) {
        notifyError("As senhas não são iguais.");
        setInvalidFields(new Set(["confirm"]));
        return;
      }
    }

    setBusy(true);

    try {
      if (isRegister) {
        await register(name.trim(), email.trim(), password);
        setNotice(true);
      } else {
        await login(email.trim(), password);
        router.replace(next);
      }
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível concluir a ação.",
      );
      setInvalidFields(new Set(isRegister ? ["email"] : ["email", "password"]));
    } finally {
      setBusy(false);
    }
  }

  const title = isRegister ? "Criar conta" : "Entrar";
  const submitLabel = isRegister ? "Criar conta" : "Entrar";
  const otherHref = isRegister
    ? `/entrar${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`
    : `/criar-conta${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`;

  if (notice) {
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-5 text-center">
        <p className="text-sm leading-relaxed">
          Conta criada. Enviamos um link de verificação para o seu e-mail. Você
          já pode usar a conta e entrar quando quiser.
        </p>
        <button
          className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
          type="button"
          onClick={() => router.replace(next)}
        >
          Continuar
        </button>
      </div>
    );
  }

  return (
    <form
      className="mx-auto flex w-full max-w-sm flex-col gap-5 text-left"
      onSubmit={submit}
      noValidate
    >
      {isRegister ? (
        <div className={styles.field} data-invalid={invalidFields.has("name")}>
          <input
            id="auth-name"
            className={styles.input}
            type="text"
            autoComplete="name"
            maxLength={120}
            placeholder=" "
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              clearInvalidField("name");
            }}
            aria-invalid={invalidFields.has("name")}
            required
          />
          <label className={styles.label} htmlFor="auth-name">
            Nome
          </label>
        </div>
      ) : null}

      <div className={styles.field} data-invalid={invalidFields.has("email")}>
        <input
          id="auth-email"
          className={styles.input}
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder=" "
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            clearInvalidField("email");
          }}
          aria-invalid={invalidFields.has("email")}
          required
        />
        <label className={styles.label} htmlFor="auth-email">
          E-mail
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <div
          className={styles.field}
          data-invalid={invalidFields.has("password")}
        >
          <input
            id="auth-password"
            className={styles.input}
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            maxLength={128}
            placeholder=" "
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              clearInvalidField("password");
            }}
            aria-describedby={isRegister ? "auth-password-help" : undefined}
            aria-invalid={invalidFields.has("password")}
            required
          />
          <label className={styles.label} htmlFor="auth-password">
            Senha
          </label>
        </div>
        {isRegister ? <PasswordFeedback password={password} /> : null}
      </div>

      {isRegister ? (
        <div className={styles.field} data-invalid={invalidFields.has("confirm")}>
          <input
            id="auth-confirm"
            className={styles.input}
            type="password"
            autoComplete="new-password"
            maxLength={128}
            placeholder=" "
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              clearInvalidField("confirm");
            }}
            aria-invalid={invalidFields.has("confirm")}
            required
          />
          <label className={styles.label} htmlFor="auth-confirm">
            Confirmar senha
          </label>
        </div>
      ) : null}

      {!isRegister ? (
        <p className="-mt-2 text-right text-xs">
          <Link
            className="text-foreground-muted underline underline-offset-4 transition-colors hover:text-foreground"
            href="/recuperar-senha"
          >
            Esqueci minha senha
          </Link>
        </p>
      ) : null}

      <button
        className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.64rem] uppercase tracking-[0.2em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
        type="submit"
        disabled={busy || status === "loading"}
      >
        {busy ? "Aguarde..." : submitLabel}
      </button>

      <p className="text-center text-xs text-foreground-muted">
        {isRegister ? "Já tem conta?" : "Ainda não tem conta?"}{" "}
        <Link
          className="text-foreground underline underline-offset-4 hover:opacity-70"
          href={otherHref}
        >
          {title === "Entrar" ? "Criar conta" : "Entrar"}
        </Link>
      </p>
    </form>
  );
}
