import Header from "../components/Header";
import FeaturedImages from "../components/homePage/FeaturedImages";
import ProductShowcase from "../components/homePage/ProductShowcase";

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <FeaturedImages />
        <ProductShowcase />
      </main>
    </>
  );
}
