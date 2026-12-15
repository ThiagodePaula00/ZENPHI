import type { ProductListItem } from "../../../lib/api";
import ProductGrid from "../../ProductGrid";
import EmptyState from "../../EmptyState";
import SectionHeading from "./SectionHeading";

type ProductSectionProps = {
  id: string;
  title: string;
  products: ProductListItem[];
};

export default function ProductSection({
  id,
  title,
  products,
}: ProductSectionProps) {
  return (
    <section
      id={id}
      className="space-y-7 py-10 md:space-y-9 md:py-12"
      aria-labelledby={`${id}-title`}
    >
      <SectionHeading
        title={title}
        titleId={`${id}-title`}
        href={id === "ofertas" ? "/ofertas" : "/produtos"}
      />

      {products.length > 0 ? (
        <ProductGrid products={products} layout="home" />
      ) : (
        <EmptyState>
          {`Nenhum produto em ${title.toLocaleLowerCase("pt-BR")} por enquanto.`}
        </EmptyState>
      )}
    </section>
  );
}
