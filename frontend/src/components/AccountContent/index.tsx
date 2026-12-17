"use client";

import { Suspense } from "react";

import AccountPanel from "../AccountPanel";
import AuthForm from "../AuthForm";
import ServicePage from "../ServicePage";
import { useAuth } from "../../lib/auth";

export default function AccountContent() {
  const { status } = useAuth();

  if (status === "loading") {
    return (
      <ServicePage title="Minha conta" caption="Área do usuário">
        <p className="py-8 text-center text-sm text-foreground-muted">
          Carregando...
        </p>
      </ServicePage>
    );
  }

  if (status === "anonymous") {
    return (
      <ServicePage title="Entrar" caption="Acesse sua conta ou crie uma conta">
        <Suspense>
          <AuthForm mode="login" />
        </Suspense>
      </ServicePage>
    );
  }

  return (
    <ServicePage title="Minha conta" caption="Área do usuário" align="start">
      <AccountPanel />
    </ServicePage>
  );
}
