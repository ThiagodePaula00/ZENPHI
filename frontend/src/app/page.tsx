import About from "../components/homePage/About";
import { Container } from "../components/Container";
import Footer from "../components/Footer";
import Header from "../components/Header";
import FeaturedImages from "../components/homePage/FeaturedImages";
import ProductShowcase, {
  type ShowcaseProduct,
} from "../components/homePage/ProductShowcase";
import ShopSections from "../components/homePage/ShopSections";
import Support from "../components/Support";
import {
  getHomeContent,
  getProducts,
  type HomeShowcaseItem,
} from "../lib/api";

const SHOWCASE_COUNT = 5;

async function getShowcaseFallback(): Promise<ShowcaseProduct[]> {
  const featured = await getProducts({ destaque: true, limit: SHOWCASE_COUNT });
  const items = [...featured.items];

  if (items.length < SHOWCASE_COUNT) {
    const recent = await getProducts({ limit: SHOWCASE_COUNT });

    for (const product of recent.items) {
      if (items.length >= SHOWCASE_COUNT) break;
      if (items.some((item) => item.id === product.id)) continue;

      items.push(product);
    }
  }

  // Fallback uses the product's own uploaded image (or none); template
  // cutouts are not stored in the repository.
  return items.slice(0, SHOWCASE_COUNT).map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    image: product.imageUrl,
    href: `/produto/${product.slug}`,
    hasStock: product.hasStock,
    variantId:
      product.variants.find((variant) => variant.stockQuantity > 0)?.id ??
      null,
  }));
}

function configuredShowcase(items: HomeShowcaseItem[]): ShowcaseProduct[] {
  return items.map((item) => ({
    id: item.productId,
    slug: item.slug,
    name: item.name,
    image: item.imageUrl,
    href: item.linkUrl,
    hasStock: item.hasStock,
    variantId: item.variantId,
  }));
}

export default async function Home() {
  const home = await getHomeContent();
  const products =
    home.showcase.length > 0
      ? configuredShowcase(home.showcase)
      : await getShowcaseFallback();

  return (
    <>
      <Header />
      <main id="inicio">
        <FeaturedImages
          slides={home.hero.slides.length > 0 ? home.hero.slides : undefined}
        />
        {products.length > 0 ? <ProductShowcase products={products} /> : null}

        <Container>
          <ShopSections
            banners={home.banners.length > 0 ? home.banners : undefined}
            favorites={home.favorites.length > 0 ? home.favorites : undefined}
          />
          <About />
          <Support />
        </Container>
      </main>
      <Footer />
    </>
  );
}
