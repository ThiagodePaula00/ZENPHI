"use client";

import { notFound, useRouter } from "next/navigation";
import { useEffect } from "react";

import AccountPanel from "../../components/AccountPanel";
import { Container } from "../../components/Container";
import Footer from "../../components/Footer";
import Header from "../../components/Header";
import ServicePage from "../../components/ServicePage";
import { useAuth } from "../../lib/auth";

export default function AdminPage() {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/entrar?next=/admin");
    }
  }, [status, router]);

  if (status === "authenticated" && user && user.role !== "admin") {
    notFound();
  }

  if (status !== "authenticated" || !user || user.role !== "admin") {
    return (
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="flex flex-1 flex-col pb-16 pt-4">
          <Container>
            <p className="py-16 text-center text-sm text-foreground-muted">
              Carregando...
            </p>
          </Container>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <ServicePage
      title="Painel administrativo"
      caption="Administrador"
      align="start"
    >
      <AccountPanel />
    </ServicePage>
  );
}
