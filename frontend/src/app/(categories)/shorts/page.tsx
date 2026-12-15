import type { Metadata } from "next";

import CategoryPage from "../../../components/CategoryPage";

export const metadata: Metadata = {
  title: "Shorts",
};

export default function ShortsPage() {
  return <CategoryPage title="Shorts" category="shorts" />;
}
