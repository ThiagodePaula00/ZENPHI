import {
  getProducts,
  type HomeBanner,
  type HomeFavoriteItem,
  type ProductListItem,
} from "../../../lib/api";
import ExploreSection from "./ExploreSection";
import FollowerFavoritesSection from "./FollowerFavoritesSection";
import HorizontalImageCarousel from "./HorizontalImageCarousel";
import ProductSection from "./ProductSection";

function fillWith(
  primary: ProductListItem[],
  fallback: ProductListItem[],
  count: number,
): ProductListItem[] {
  const items = [...primary];

  for (const product of fallback) {
    if (items.length >= count) break;
    if (items.some((item) => item.id === product.id)) continue;

    items.push(product);
  }

  return items.slice(0, count);
}

export default async function ShopSections({
  banners,
  favorites: configuredFavorites,
}: {
  banners?: HomeBanner[];
  favorites?: HomeFavoriteItem[];
}) {
  const [recent, featured, promo] = await Promise.all([
    getProducts({ ordenar: "recentes", limit: 24 }),
    getProducts({ destaque: true, limit: 8 }),
    getProducts({ promo: true, limit: 8 }),
  ]);

  const bestSellers = fillWith(recent.items, featured.items, 8);
  const fallbackFavorites = fillWith(featured.items, recent.items, 3);
  const favorites = configuredFavorites?.length
    ? configuredFavorites.map((item) => ({
        id: item.productId,
        slug: item.slug,
        name: item.name,
        imageUrl: item.imageUrl,
        imageAlt: item.imageAlt,
      }))
    : fallbackFavorites;
  const offers = promo.items.slice(0, 8);

  return (
    <div id="shop-sections">
      <hr className="my-8 border-t foreground-muted" />

      <FollowerFavoritesSection products={favorites} />

      <ProductSection id="mais-vendidos" title="Mais vendidos" products={bestSellers} />

      <ProductSection id="ofertas" title="Ofertas" products={offers} />

      <ExploreSection products={recent.items} />

      <div className="my-8">
        <HorizontalImageCarousel banners={banners} />
      </div>

      <hr className="mt-8 border-t foreground-muted" />
    </div>
  );
}
