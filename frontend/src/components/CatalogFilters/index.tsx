import Link from "next/link";

import type { CategorySummary, ProductSize } from "../../lib/api";
import { SIZE_ORDER, sizeLabel } from "../../lib/catalog";

export type CatalogFilterValues = {
  q?: string;
  categoria?: string;
  tamanho?: string;
  promo?: string;
  destaque?: string;
  ordenar?: string;
};

type CatalogFiltersProps = {
  categories: CategorySummary[];
  values: CatalogFilterValues;
  basePath?: string;
};

function hrefWith(
  basePath: string,
  values: CatalogFilterValues,
  patch: CatalogFilterValues,
): string {
  const next: CatalogFilterValues = { ...values, ...patch };
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(next)) {
    if (value) search.set(key, value);
  }

  const query = search.toString();

  return query ? `${basePath}?${query}` : basePath;
}

const chipBase =
  "inline-flex min-h-9 items-center rounded-sm border px-3 text-[0.62rem] uppercase tracking-[0.14em] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

const chipOn = "border-foreground bg-foreground text-background";
const chipOff = "border-border";

const orders: { value: string; label: string }[] = [
  { value: "recentes", label: "Recentes" },
  { value: "preco-asc", label: "Menor preço" },
  { value: "preco-desc", label: "Maior preço" },
];

export default function CatalogFilters({
  categories,
  values,
  basePath = "/produtos",
}: CatalogFiltersProps) {
  const sizeIsActive = (size: ProductSize) => values.tamanho === size;
  const order = values.ordenar ?? "recentes";
  const hasFilters = Boolean(
    values.categoria || values.tamanho || values.promo || values.destaque,
  );
  const href = (patch: CatalogFilterValues) => hrefWith(basePath, values, patch);

  return (
    <div className="space-y-6 border-y border-border py-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <span className="w-full text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted sm:w-auto">
          Categoria
        </span>
        <Link data-press-feedback className={`${chipBase} ${!values.categoria ? chipOn : chipOff}`} href={href({ categoria: undefined })}>
          Todas
        </Link>
        {categories.map((category) => (
          <Link
            data-press-feedback
            key={category.value}
            className={`${chipBase} ${values.categoria === category.value ? chipOn : chipOff}`}
            href={href({ categoria: category.value })}
          >
            {category.label}
            <span className="ml-1.5 text-[0.55rem] opacity-60">
              {category.count}
            </span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <span className="w-full text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted sm:w-auto">
          Tamanho
        </span>
        {SIZE_ORDER.map((size) => (
          <Link
            data-press-feedback
            key={size}
            className={`${chipBase} min-w-9 justify-center px-2.5 ${sizeIsActive(size) ? chipOn : chipOff}`}
            href={href({
              tamanho: sizeIsActive(size) ? undefined : size,
            })}
            aria-label={`Tamanho ${sizeLabel(size)}`}
          >
            {sizeLabel(size)}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <span className="w-full text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted sm:w-auto">
          Filtrar
        </span>
        <Link
          data-press-feedback
          className={`${chipBase} ${values.promo === "true" ? chipOn : chipOff}`}
          href={href({
            promo: values.promo === "true" ? undefined : "true",
          })}
        >
          Em oferta
        </Link>
        <Link
          data-press-feedback
          className={`${chipBase} ${values.destaque === "true" ? chipOn : chipOff}`}
          href={href({
            destaque: values.destaque === "true" ? undefined : "true",
          })}
        >
          Destaques
        </Link>
        {hasFilters ? (
          <Link
            data-press-feedback
            className={`${chipBase} ${chipOff}`}
            href={hrefWith(basePath, { q: values.q }, {})}
          >
            Limpar
          </Link>
        ) : null}

        <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[0.58rem] uppercase tracking-[0.2em] text-foreground-muted">
            Ordenar
          </span>
          {orders.map((item) => (
            <Link
              data-press-feedback
              key={item.value}
              className={`${chipBase} ${order === item.value ? chipOn : chipOff}`}
              href={href({ ordenar: item.value })}
            >
              {item.label}
            </Link>
          ))}
        </span>
      </div>
    </div>
  );
}
