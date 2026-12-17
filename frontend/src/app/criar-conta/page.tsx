import type { Metadata } from "next";
import { Suspense } from "react";

import AuthForm from "../../components/AuthForm";
import ServicePage from "../../components/ServicePage";

export const metadata: Metadata = {
  title: "Criar conta",
};

export default function RegisterPage() {
  return (
    <ServicePage title="Criar conta" caption="Cadastro de usuário">
      <Suspense>
        <AuthForm mode="register" />
      </Suspense>
    </ServicePage>
  );
}
