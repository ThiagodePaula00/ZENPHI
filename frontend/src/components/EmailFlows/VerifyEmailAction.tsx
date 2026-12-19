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

export default function VerifyEmailAction() {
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
      "/api/auth/verify-email",
      { token },
      "Não foi possível verificar o e-mail.",
    ).then((result) => {
      setState(
        result.ok
          ? {
              status: "done",
              message: "E-mail verificado. Sua conta está pronta.",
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
          <Link className={linkButtonClasses} href="/conta">
            Ir para minha conta
          </Link>
        ) : null}
        <Link className={textLinkClasses} href="/">
          Voltar para a loja
        </Link>
      </div>
    </div>
  );
}
