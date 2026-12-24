import type { Metadata } from "next";

import Checkout from "../../../components/Checkout";
import ServicePage from "../../../components/ServicePage";

export const metadata: Metadata = {
  title: "Pagamento",
};

export default function CheckoutPage() {
  return (
    <ServicePage title="Pagamento" caption="Finalizar compra" align="start">
      <Checkout />
    </ServicePage>
  );
}
