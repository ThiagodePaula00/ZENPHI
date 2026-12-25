"use client";

import { useEffect, useState } from "react";

import { apiFetch } from "../../lib/auth";

export default function UnsubscribeNewsletter() {
  const [message, setMessage] = useState("Processando seu descadastro...");

  useEffect(() => {
    let cancelled = false;
    const hash = window.location.hash;
    const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : "");
    const token = params.get("token");

    if (!token) {
      queueMicrotask(() => {
        if (!cancelled) setMessage("Link de descadastro inválido.");
      });
      return () => {
        cancelled = true;
      };
    }

    apiFetch<{ message: string }>("/newsletter/unsubscribe", {
      method: "POST",
      body: { token },
    })
      .then((result) => {
        if (!cancelled) setMessage(result.message);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setMessage(
            caught instanceof Error
              ? caught.message
              : "Não foi possível concluir o descadastro.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <p className="py-8 text-center text-sm text-foreground-muted" role="status">
      {message}
    </p>
  );
}
