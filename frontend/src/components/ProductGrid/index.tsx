import type { ProductListItem } from "../../lib/api";
import ElasticScroller from "../ElasticScroller";
import ProductCard from "../ProductCard";

const HOME_LIMIT = 8;

type ProductGridProps = {
  products: ProductListItem[];
  layout?: "catalog" | "home";
};

export default function ProductGrid({
  products,
  layout = "catalog",
}: ProductGridProps) {
  if (layout === "home") {
    const items = products.slice(0, HOME_LIMIT);

    return (
      <ElasticScroller className="scroll-px-4 pb-2 sm:overflow-x-visible">
        <ul className="grid grid-flow-col auto-cols-[calc(50%-0.5rem)] gap-x-4 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-4 sm:gap-x-6 sm:gap-y-16">
          {items.map((product, index) => (
            <li key={product.id} className="min-w-0">
              <ProductCard product={product} priority={index < 4} />
            </li>
          ))}
        </ul>
      </ElasticScroller>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-16 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((product, index) => (
        <li key={product.id} className="min-w-0">
          <ProductCard product={product} priority={index < 4} />
        </li>
      ))}
    </ul>
  );
}
