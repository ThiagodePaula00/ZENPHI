"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  linkButtonClasses,
  postJson,
  textLinkClasses,
  useHashParams,
} from "./client";

type State = {
  status: "working" | "done" | "error";
  message: string;
};

export default function ConfirmEmailChangeAction() {
  const token = useHashParams().get("token");
  const [state, setState] = useState<State>({
    status: "working",
    message: "Validando link...",
  });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;

    void postJson(
      "/api/auth/confirm-email-change",
      { token },
      "Link inválido ou expirado.",
    ).then((result) => {
      setState(
        result.ok
          ? {
              status: "done",
              message:
                "E-mail alterado. Entre novamente com o novo endereço.",
            }
          : { status: "error", message: result.message },
      );
    });
  }, [token]);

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

  return (
    <div className="flex flex-col items-center gap-5">
      <p
        aria-live="polite"
        className={
          state.status === "error" ? "text-foreground" : "text-foreground-muted"
        }
      >
        {state.message}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {state.status === "done" ? (
          <Link className={linkButtonClasses} href="/entrar">
            Entrar
          </Link>
        ) : null}
        <Link className={textLinkClasses} href="/">
          Voltar para a loja
        </Link>
      </div>
    </div>
  );
}
