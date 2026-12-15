import CartStatus from "../../../components/CartStatus";
import ServicePage from "../../../components/ServicePage";

export default function CartPage() {
  return (
    <ServicePage title="Carrinho" caption="Itens do seu carrinho">
      <CartStatus />
    </ServicePage>
  );
}
