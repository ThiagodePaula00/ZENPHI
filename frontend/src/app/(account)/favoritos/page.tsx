import EmptyState from "../../../components/EmptyState";
import ServicePage from "../../../components/ServicePage";

export default function FavoritesPage() {
  return (
    <ServicePage title="Favoritos" caption="lista de desejos">
      <EmptyState>Você ainda não tem itens favoritos.</EmptyState>
    </ServicePage>
  );
}
