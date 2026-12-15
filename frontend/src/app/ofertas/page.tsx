import type { Metadata } from "next";

import CatalogView from "../../components/CatalogView";

export const metadata: Metadata = {
  title: "Ofertas",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

function normalize(
  searchParams: Record<string, string | string[] | undefined>,
): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};

  for (const [key, value] of Object.entries(searchParams)) {
    values[key] = Array.isArray(value) ? value[0] : value;
  }

  return values;
}

export default async function OffersPage({ searchParams }: PageProps) {
  const params = normalize(await searchParams);

  return (
    <CatalogView
      title="Ofertas"
      caption="Preços reduzidos"
      searchParams={params}
      promoOnly
    />
  );
}
