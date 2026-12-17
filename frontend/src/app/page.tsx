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
import { getProducts, type ProductCategory } from "../lib/api";

const SHOWCASE_COUNT = 5;

// Transparent product cutouts for the featured carousel. Some products
// currently share the same image.
const SHOWCASE_IMAGES: Record<ProductCategory, string[]> = {
  camisetas: ["showcase-02.png", "showcase-01.png", "showcase-06.png"],
  casacos: ["showcase-03.png"],
  calcas: ["showcase-04.png"],
  shorts: ["showcase-04.png"],
  acessorios: ["showcase-05.png"],
};

async function getShowcaseProducts(): Promise<ShowcaseProduct[]> {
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

  // Reuse the least-used image first to avoid repeating photos in the showcase.
  const used = new Map<string, number>();

  return items.slice(0, SHOWCASE_COUNT).map((product) => {
    const photos = SHOWCASE_IMAGES[product.category];
    const photo = photos.reduce((best, candidate) =>
      (used.get(candidate) ?? 0) < (used.get(best) ?? 0) ? candidate : best,
    );

    used.set(photo, (used.get(photo) ?? 0) + 1);

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      image: `/images/productImages/${photo}`,
      hasStock: product.hasStock,
      variantId:
        product.variants.find((variant) => variant.stockQuantity > 0)?.id ??
        null,
    };
  });
}

export default async function Home() {
  const products = await getShowcaseProducts();

  return (
    <>
      <Header />
      <main id="inicio">
        <FeaturedImages />
        {products.length > 0 ? <ProductShowcase products={products} /> : null}

        <Container>
          <ShopSections />
          <About />
          <Support />
        </Container>
      </main>
      <Footer />
    </>
  );
}
