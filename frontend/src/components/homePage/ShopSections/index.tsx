import ExploreSection from "./ExploreSection";
import FollowerFavoritesSection from "./FollowerFavoritesSection";
import HorizontalImageCarousel from "./HorizontalImageCarousel";
import ProductSection from "./ProductSection";

export default function ShopSections() {
  return (
    <div id="shop-sections">
      <hr className="my-8 border-t foreground-muted" />

      <FollowerFavoritesSection />

      <ProductSection id="mais-vendidos" title="Mais vendidos" />

      <ProductSection id="ofertas" title="Ofertas" />

      <ExploreSection />

      <div className="my-8">
        <HorizontalImageCarousel />
      </div>

      <hr className="mt-8 border-t foreground-muted" />
    </div>
  );
}
