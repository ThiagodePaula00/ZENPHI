import type { Metadata } from "next";

import CategoryPage from "../../../components/CategoryPage";

export const metadata: Metadata = {
  title: "Acessórios",
};

export default function AcessoriosPage() {
  return <CategoryPage title="Acessórios" category="acessorios" />;
}
