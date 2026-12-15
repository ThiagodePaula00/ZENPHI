import type { Metadata } from "next";

import CategoryPage from "../../../components/CategoryPage";

export const metadata: Metadata = {
  title: "Casacos",
};

export default function CasacosPage() {
  return <CategoryPage title="Casacos" category="casacos" />;
}
