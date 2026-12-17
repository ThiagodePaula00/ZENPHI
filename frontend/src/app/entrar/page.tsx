import type { Metadata } from "next";
import { Suspense } from "react";

import AuthForm from "../../components/AuthForm";
import ServicePage from "../../components/ServicePage";

export const metadata: Metadata = {
  title: "Entrar",
};

export default function LoginPage() {
  return (
    <ServicePage title="Entrar" caption="Acesse sua conta">
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </ServicePage>
  );
}
