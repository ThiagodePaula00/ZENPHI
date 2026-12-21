"use client";

import Link from "next/link";
import { useState } from "react";

import { logout } from "../../lib/auth";
import {
  linkButtonClasses,
  postJson,
  textLinkClasses,
  useHashParams,
} from "./client";

type Action = "confirm" | "cancel";

type State = {
  status: "idle" | "working" | "done" | "error";
  message: string | null;
};

export default function DeletionTokenAction() {
  const params = useHashParams();
  const token = params.get("token");
  const action: Action = params.get("action") === "cancel" ? "cancel" : "confirm";
  const [state, setState] = useState<State>({ status: "idle", message: null });

  async function run() {
    if (!token) return;

    setState({ status: "working", message: null });

    const result =
      action === "cancel"
        ? await postJson(
            "/api/auth/account/delete/cancel",
            { token },
            "Link inválido ou expirado.",
          )
        : await postJson(
            "/api/auth/account/delete/confirm",
            { token },
            "Link inválido ou expirado.",
          );

    if (result.ok && action === "confirm") {
      // Confirmation ends every session. Clear the local login right away.
      await logout();
    }

    setState({
      status: result.ok ? "done" : "error",
      message: result.message,
    });
  }

  if (!token) {
    return (
      <div className="flex flex-col items-center gap-5">
        <p>Link inválido ou expirado.</p>
        <Link className={textLinkClasses} href="/">
          Voltar para a loja
        </Link>
      </div>
    );
  }

  if (state.status === "done") {
    return (
      <div className="flex flex-col items-center gap-5">
        <p aria-live="polite">{state.message}</p>
        <Link className={linkButtonClasses} href={action === "cancel" ? "/entrar" : "/"}>
          {action === "cancel" ? "Entrar" : "Ir para a loja"}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5">
      {action === "cancel" ? (
        <>
          <p>
            Você pediu para cancelar a exclusão da sua conta ZENφ. A conta
            continua ativa e nenhum dado será apagado.
          </p>
          <button
            className={linkButtonClasses}
            type="button"
            disabled={state.status === "working"}
            onClick={() => void run()}
          >
            {state.status === "working" ? "Cancelando..." : "Cancelar exclusão"}
          </button>
        </>
      ) : (
        <>
          <p>
            Ao confirmar, sua conta entra em um prazo de 7 dias antes da
            exclusão definitiva. Você sai da conta agora. Para manter a conta,
            cancele pelo link enviado por e-mail ou entre na sua conta durante o
            prazo. Pedidos em aberto bloqueiam a exclusão.
          </p>
          <button
            className={linkButtonClasses}
            type="button"
            disabled={state.status === "working"}
            onClick={() => void run()}
          >
            {state.status === "working" ? "Confirmando..." : "Confirmar exclusão"}
          </button>
        </>
      )}
      {state.status === "error" && state.message ? (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {state.message}
        </p>
      ) : null}
      <Link className={textLinkClasses} href="/">
        Voltar para a loja
      </Link>
    </div>
  );
}
