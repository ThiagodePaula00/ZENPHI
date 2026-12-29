import type { Metadata } from "next";
import { Suspense } from "react";

import Checkout from "../../../components/Checkout";
import ServicePage from "../../../components/ServicePage";

export const metadata: Metadata = {
  title: "Pagamento",
};

export default function CheckoutPage() {
  return (
    <ServicePage title="Pagamento" caption="Finalizar compra" align="start">
      <Suspense
        fallback={
          <p className="py-8 text-center text-sm text-foreground-muted">
            Carregando checkout...
          </p>
        }
      >
        <Checkout />
      </Suspense>
    </ServicePage>
  );
}
