import type { Metadata } from "next";

import CategoryPage from "../../../components/CategoryPage";

export const metadata: Metadata = {
  title: "Camisetas",
};

export default function CamisetasPage() {
  return <CategoryPage title="Camisetas" category="camisetas" />;
}
