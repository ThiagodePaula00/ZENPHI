import type { Metadata } from "next";

import OrdersList from "../../../components/OrdersList";
import ServicePage from "../../../components/ServicePage";

export const metadata: Metadata = {
  title: "Meus pedidos",
};

export default function OrdersPage() {
  return (
    <ServicePage title="Meus pedidos" caption="Histórico e acompanhamento" align="start">
      <OrdersList />
    </ServicePage>
  );
}
