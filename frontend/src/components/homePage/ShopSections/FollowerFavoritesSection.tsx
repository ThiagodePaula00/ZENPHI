import Image from "next/image";
import Link from "next/link";

import type { ProductListItem } from "../../../lib/api";

type FollowerFavoritesSectionProps = {
  products: Pick<
    ProductListItem,
    "id" | "slug" | "name" | "imageUrl" | "imageAlt"
  >[];
};

export default function FollowerFavoritesSection({
  products,
}: FollowerFavoritesSectionProps) {
  if (products.length === 0) return null;

  return (
    <section className="space-y-3 py-8" aria-labelledby="queridinhos-title">
      <h2
        id="queridinhos-title"
        className="text-xl font-bold leading-tight md:text-2xl"
      >
        Queridinhos dos seguidores
      </h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {products.map((product) => (
          <figure key={product.id} className="min-w-0">
            <Link
              href={`/produto/${product.slug}`}
              aria-label={`Ver ${product.name}`}
              className="group block no-underline"
            >
              <div className="relative aspect-square overflow-hidden rounded-xl bg-foreground/5">
                {product.imageUrl ? (
                  <Image
                    src={product.imageUrl}
                    alt={product.imageAlt || product.name}
                    fill
                    sizes="(max-width: 639px) 100vw, 33vw"
                    className="object-cover transition-[scale,rotate] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 group-hover:rotate-2"
                  />
                ) : null}
              </div>
              <span className="block pt-1.5 text-sm font-normal transition-[font-weight] group-hover:font-bold">
                {product.name}
              </span>
            </Link>
          </figure>
        ))}
      </div>
    </section>
  );
}
