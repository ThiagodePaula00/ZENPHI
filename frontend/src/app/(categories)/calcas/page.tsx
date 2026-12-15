import type { Metadata } from "next";

import CategoryPage from "../../../components/CategoryPage";

export const metadata: Metadata = {
  title: "Calças",
};

export default function CalcasPage() {
  return <CategoryPage title="Calças" category="calcas" />;
}
