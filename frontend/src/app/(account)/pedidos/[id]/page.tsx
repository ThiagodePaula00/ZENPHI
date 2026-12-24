import type { Metadata } from "next";

import OrderDetail from "../../../../components/OrderDetail";
import ServicePage from "../../../../components/ServicePage";

export const metadata: Metadata = {
  title: "Pedido",
};

// The id comes from the URL and the page is always personal (never cached).
export const instant = false;

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <ServicePage title="Pedido" caption="Detalhes e acompanhamento" align="start">
      <OrderDetail orderId={id} />
    </ServicePage>
  );
}
