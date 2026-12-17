import FavoritesList from "../../../components/FavoritesList";
import ServicePage from "../../../components/ServicePage";

export default function FavoritesPage() {
  return (
    <ServicePage title="Favoritos" caption="lista de desejos">
      <FavoritesList />
    </ServicePage>
  );
}
