"use client";

import {
  IconLock,
  IconLogout,
  IconMail,
  IconPackage,
  IconTrash,
  IconUser,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import {
  ApiError,
  cancelAccountDeletion,
  cancelPendingEmailChange,
  changeEmail,
  changePassword,
  logout,
  requestAccountDeletion,
  resendVerification,
  useAuth,
} from "../../lib/auth";
import { notifyError, notifySuccess } from "../../lib/toast";
import ProfilePhoto from "../ProfilePhoto";
import styles from "../AuthForm/auth-form.module.css";

type Tab = "orders" | "account";
type AccountField =
  | "email"
  | "emailPassword"
  | "currentPassword"
  | "newPassword"
  | "confirmPassword"
  | "deletePassword";

const primaryButtonClasses =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.18em] text-background transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const outlineButtonClasses =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-5 text-[0.62rem] uppercase tracking-[0.18em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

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

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function formatScheduledDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

function OrdersPanel() {
  return (
    <section aria-labelledby="account-orders-title">
      <h2
        id="account-orders-title"
        className="text-[0.72rem] uppercase tracking-[0.18em]"
      >
        Pedidos
      </h2>
      <p className="mt-2 text-xs text-foreground-muted">
        Acompanhe o status, o pagamento e converse com a loja sobre cada
        compra.
      </p>
      <Link
        className="mt-5 inline-flex min-h-10 items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80"
        href="/pedidos"
      >
        Ver meus pedidos
      </Link>
    </section>
  );
}

export function AccountDetails() {
  const router = useRouter();
  const { user } = useAuth();

  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);

  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteAccepted, setDeleteAccepted] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [emailCancelBusy, setEmailCancelBusy] = useState(false);
  const [invalidFields, setInvalidFields] = useState<Set<AccountField>>(
    () => new Set(),
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;

    const timer = window.setInterval(() => {
      setResendCooldown((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  if (!user) return null;

  function clearInvalidField(field: AccountField) {
    setInvalidFields((current) => {
      if (!current.has(field)) return current;

      const next = new Set(current);
      next.delete(field);
      return next;
    });
  }

  async function confirmLogout() {
    if (logoutBusy) return;

    setLogoutBusy(true);

    try {
      await logout();
      router.replace("/");
    } finally {
      setLogoutBusy(false);
      setLogoutConfirm(false);
    }
  }

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvalidFields(new Set());

    const nextEmail = email.trim();

    if (!nextEmail) {
      notifyError("Informe o novo e-mail.");
      setInvalidFields(new Set(["email"]));
      return;
    }

    if (!emailPassword) {
      notifyError("Informe sua senha atual.");
      setInvalidFields(new Set(["emailPassword"]));
      return;
    }

    setEmailBusy(true);

    try {
      const message = await changeEmail(nextEmail, emailPassword);
      setEmail("");
      setEmailPassword("");
      notifySuccess(message);
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível trocar o e-mail."));
      setInvalidFields(new Set(["email", "emailPassword"]));
    } finally {
      setEmailBusy(false);
    }
  }

  async function cancelEmailChange() {
    if (emailCancelBusy) return;

    setEmailCancelBusy(true);

    try {
      const message = await cancelPendingEmailChange();
      setEmail("");
      setEmailPassword("");
      notifySuccess(message);
    } catch (caught) {
      notifyError(
        errorText(caught, "Não foi possível cancelar a troca de e-mail."),
      );
    } finally {
      setEmailCancelBusy(false);
    }
  }

  async function resendEmailVerification() {
    if (resendBusy || resendCooldown > 0) return;

    setResendBusy(true);

    try {
      const message = await resendVerification();
      notifySuccess(message);
      setResendCooldown(60);
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível enviar o link."));

      if (caught instanceof ApiError && caught.status === 429) {
        setResendCooldown(60);
      }
    } finally {
      setResendBusy(false);
    }
  }

  async function cancelDeletion() {
    if (cancelBusy) return;

    setCancelBusy(true);

    try {
      const message = await cancelAccountDeletion();
      notifySuccess(message);
    } catch (caught) {
      notifyError(
        errorText(caught, "Não foi possível cancelar a exclusão."),
      );
    } finally {
      setCancelBusy(false);
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvalidFields(new Set());

    if (!currentPassword) {
      notifyError("Informe sua senha atual.");
      setInvalidFields(new Set(["currentPassword"]));
      return;
    }

    const issue = passwordIssue(newPassword);

    if (issue) {
      notifyError(issue);
      setInvalidFields(new Set(["newPassword"]));
      return;
    }

    if (newPassword !== confirmPassword) {
      notifyError("As senhas novas não são iguais.");
      setInvalidFields(new Set(["confirmPassword"]));
      return;
    }

    if (newPassword === currentPassword) {
      notifyError("A nova senha deve ser diferente da senha atual.");
      setInvalidFields(new Set(["newPassword"]));
      return;
    }

    setPasswordBusy(true);

    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      notifySuccess(
        "Senha alterada. As outras sessões abertas foram encerradas.",
      );
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível trocar a senha."));
      setInvalidFields(new Set(["currentPassword"]));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function submitDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInvalidFields(new Set());

    if (!deletePassword) {
      notifyError("Informe sua senha atual.");
      setInvalidFields(new Set(["deletePassword"]));
      return;
    }

    if (!deleteAccepted) {
      notifyError("Confirme que entende que a exclusão é permanente.");
      return;
    }

    setDeleteBusy(true);

    try {
      const message = await requestAccountDeletion(deletePassword);
      setDeletePassword("");
      setDeleteAccepted(false);
      notifySuccess(message);
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível solicitar a exclusão."));
      setInvalidFields(new Set(["deletePassword"]));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <ProfilePhoto />
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div>
          <h2 className="text-[0.72rem] uppercase tracking-[0.18em]">Conta</h2>
          <p className="mt-2 text-sm">{user.name}</p>
          <p className="text-xs text-foreground-muted">{user.email}</p>
        </div>

        {logoutConfirm ? (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Confirmar saída"
          >
            <span className="text-xs text-foreground-muted">
              Encerrar sessão?
            </span>
            <button
              className={primaryButtonClasses}
              type="button"
              disabled={logoutBusy}
              onClick={() => void confirmLogout()}
            >
              <IconLogout className="size-4" stroke={1.75} aria-hidden="true" />
              {logoutBusy ? "Saindo..." : "Sair"}
            </button>
            <button
              className={outlineButtonClasses}
              type="button"
              disabled={logoutBusy}
              onClick={() => setLogoutConfirm(false)}
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            className={outlineButtonClasses}
            type="button"
            onClick={() => setLogoutConfirm(true)}
          >
            <IconLogout className="size-4" stroke={1.75} aria-hidden="true" />
            Sair
          </button>
        )}
      </div>

      {!user.emailVerified ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <p className="max-w-xl leading-relaxed">
            Seu e-mail <strong>{user.email}</strong> ainda não foi verificado.
            Enviamos um link de confirmação para esse endereço.
          </p>
          <button
            className={outlineButtonClasses}
            type="button"
            disabled={resendBusy || resendCooldown > 0}
            onClick={() => void resendEmailVerification()}
          >
            {resendBusy
              ? "Enviando..."
              : resendCooldown > 0
                ? `Reenviar em ${resendCooldown}s`
                : "Reenviar link"}
          </button>
        </div>
      ) : null}

      {user.deletionScheduledFor ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs">
          <p className="max-w-xl leading-relaxed">
            Sua conta está agendada para exclusão em{" "}
            <strong>{formatScheduledDate(user.deletionScheduledFor)}</strong>.
            Enquanto isso ela continua acessível. Para manter a conta, cancele
            antes desse prazo.
          </p>
          <button
            className={outlineButtonClasses}
            type="button"
            disabled={cancelBusy}
            onClick={() => void cancelDeletion()}
          >
            {cancelBusy ? "Cancelando..." : "Cancelar exclusão"}
          </button>
        </div>
      ) : null}

      <section aria-labelledby="account-email-title">
        <h3
          id="account-email-title"
          className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.18em]"
        >
          <IconMail className="size-4" stroke={1.75} aria-hidden="true" />
          Trocar e-mail
        </h3>
        <p className="mt-2 text-xs text-foreground-muted">
          Informe o novo e-mail. Para confirmar, digite sua senha atual.
          Enviaremos um link de confirmação para o novo endereço e um aviso para
          o atual. O endereço só muda depois da confirmação.
        </p>

        {user.pendingEmail ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-xs">
            <p className="max-w-md leading-relaxed">
              Confirme o link enviado para <strong>{user.pendingEmail}</strong>.
              Enquanto não confirmar, seu e-mail atual continua valendo.
            </p>
            <button
              className={outlineButtonClasses}
              type="button"
              disabled={emailCancelBusy}
              onClick={() => void cancelEmailChange()}
            >
              {emailCancelBusy ? "Cancelando..." : "Cancelar troca pendente"}
            </button>
          </div>
        ) : null}

        <form className="mt-4 flex max-w-md flex-col gap-4" onSubmit={submitEmail} noValidate>
          <div className={styles.field} data-invalid={invalidFields.has("email")}>
            <input
              id="account-email"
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
            <label className={styles.label} htmlFor="account-email">
              Novo e-mail
            </label>
          </div>
          <div
            className={styles.field}
            data-invalid={invalidFields.has("emailPassword")}
          >
            <input
              id="account-email-password"
              className={styles.input}
              type="password"
              autoComplete="current-password"
              maxLength={128}
              placeholder=" "
              value={emailPassword}
              onChange={(event) => {
                setEmailPassword(event.target.value);
                clearInvalidField("emailPassword");
              }}
              aria-invalid={invalidFields.has("emailPassword")}
              required
            />
            <label className={styles.label} htmlFor="account-email-password">
              Senha atual
            </label>
          </div>

          <div>
            <button className={primaryButtonClasses} type="submit" disabled={emailBusy}>
              {emailBusy ? "Salvando..." : "Salvar e-mail"}
            </button>
          </div>
        </form>
      </section>

      <section className="border-t border-border pt-8" aria-labelledby="account-password-title">
        <h3
          id="account-password-title"
          className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.18em]"
        >
          <IconLock className="size-4" stroke={1.75} aria-hidden="true" />
          Trocar senha
        </h3>
        <p className="mt-2 text-xs text-foreground-muted">
          Confirme a senha atual antes de definir a nova. Use 8 ou mais
          caracteres, com letras maiúsculas e minúsculas, número e caractere
          especial.
        </p>

        <form className="mt-4 flex max-w-md flex-col gap-4" onSubmit={submitPassword} noValidate>
          <div
            className={styles.field}
            data-invalid={invalidFields.has("currentPassword")}
          >
            <input
              id="account-current-password"
              className={styles.input}
              type="password"
              autoComplete="current-password"
              maxLength={128}
              placeholder=" "
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                clearInvalidField("currentPassword");
              }}
              aria-invalid={invalidFields.has("currentPassword")}
              required
            />
            <label className={styles.label} htmlFor="account-current-password">
              Senha atual
            </label>
          </div>
          <div
            className={styles.field}
            data-invalid={invalidFields.has("newPassword")}
          >
            <input
              id="account-new-password"
              className={styles.input}
              type="password"
              autoComplete="new-password"
              maxLength={128}
              placeholder=" "
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                clearInvalidField("newPassword");
              }}
              aria-invalid={invalidFields.has("newPassword")}
              required
            />
            <label className={styles.label} htmlFor="account-new-password">
              Nova senha
            </label>
          </div>
          <div
            className={styles.field}
            data-invalid={invalidFields.has("confirmPassword")}
          >
            <input
              id="account-confirm-password"
              className={styles.input}
              type="password"
              autoComplete="new-password"
              maxLength={128}
              placeholder=" "
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearInvalidField("confirmPassword");
              }}
              aria-invalid={invalidFields.has("confirmPassword")}
              required
            />
            <label
              className={styles.label}
              htmlFor="account-confirm-password"
            >
              Confirmar nova senha
            </label>
          </div>

          <div>
            <button className={primaryButtonClasses} type="submit" disabled={passwordBusy}>
              {passwordBusy ? "Salvando..." : "Salvar senha"}
            </button>
          </div>
        </form>
      </section>

      <section className="border-t border-border pt-8" aria-labelledby="account-delete-title">
        <h3
          id="account-delete-title"
          className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.18em]"
        >
          <IconTrash className="size-4" stroke={1.75} aria-hidden="true" />
          Excluir conta
        </h3>
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-foreground-muted">
          A exclusão acontece em duas etapas: confirme sua senha, receba um link
          por e-mail e confirme o link. A conta fica agendada por 7 dias e pode
          ser cancelada até lá pelo link ou entrando na conta. Depois do prazo, a
          conta, o carrinho e os favoritos são apagados. Pedidos em aberto
          bloqueiam a exclusão.
        </p>

        {user.deletionScheduledFor ? null : (
        <form className="mt-4 flex max-w-md flex-col gap-4" onSubmit={submitDelete} noValidate>
          <div
            className={styles.field}
            data-invalid={invalidFields.has("deletePassword")}
          >
            <input
              id="account-delete-password"
              className={styles.input}
              type="password"
              autoComplete="current-password"
              maxLength={128}
              placeholder=" "
              value={deletePassword}
              onChange={(event) => {
                setDeletePassword(event.target.value);
                clearInvalidField("deletePassword");
              }}
              aria-invalid={invalidFields.has("deletePassword")}
              required
            />
            <label className={styles.label} htmlFor="account-delete-password">
              Senha atual
            </label>
          </div>

          <label className="flex items-start gap-2 text-xs leading-relaxed text-foreground-muted">
            <input
              id="account-delete-confirm"
              className="mt-0.5 size-4 accent-foreground"
              type="checkbox"
              checked={deleteAccepted}
              onChange={(event) => setDeleteAccepted(event.target.checked)}
            />
            Entendo que a exclusão apaga a conta, o carrinho e os favoritos
            depois de 7 dias, e que posso cancelar até lá pelo link ou
            entrando na conta.
          </label>

          <div>
            <button className={primaryButtonClasses} type="submit" disabled={deleteBusy}>
              {deleteBusy ? "Enviando..." : "Solicitar exclusão da conta"}
            </button>
          </div>
        </form>
        )}
      </section>
    </div>
  );
}

export default function AccountPanel() {
  const [tab, setTab] = useState<Tab>("orders");

  return (
    <div className="flex flex-col gap-8 text-left">
      <div
        className="relative grid grid-cols-2 gap-1 rounded-md border border-border p-1"
        role="tablist"
        aria-label="Seções da conta"
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.375rem)] rounded-sm bg-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            tab === "account" ? "translate-x-[calc(100%+0.25rem)]" : "translate-x-0"
          }`}
        />
        <button
          id="account-tab-orders"
          className={`relative z-10 flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-sm text-[0.64rem] uppercase tracking-[0.18em] transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
            tab === "orders"
              ? "text-background"
              : "text-foreground-muted hover:text-foreground"
          }`}
          type="button"
          role="tab"
          aria-selected={tab === "orders"}
          aria-controls="account-panel-orders"
          onClick={() => setTab("orders")}
        >
          <IconPackage className="size-4" stroke={1.75} aria-hidden="true" />
          Pedidos
        </button>
        <button
          id="account-tab-account"
          className={`relative z-10 flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-sm text-[0.64rem] uppercase tracking-[0.18em] transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
            tab === "account"
              ? "text-background"
              : "text-foreground-muted hover:text-foreground"
          }`}
          type="button"
          role="tab"
          aria-selected={tab === "account"}
          aria-controls="account-panel-account"
          onClick={() => setTab("account")}
        >
          <IconUser className="size-4" stroke={1.75} aria-hidden="true" />
          Conta
        </button>
      </div>

      {tab === "orders" ? (
        <div id="account-panel-orders" role="tabpanel" aria-labelledby="account-tab-orders">
          <OrdersPanel />
        </div>
      ) : (
        <div id="account-panel-account" role="tabpanel" aria-labelledby="account-tab-account">
          <AccountDetails />
        </div>
      )}
    </div>
  );
}
