import About from "../components/homePage/About";
import { Container } from "../components/Container";
import Footer from "../components/Footer";
import Header from "../components/Header";
import FeaturedImages from "../components/homePage/FeaturedImages";
import ProductShowcase from "../components/homePage/ProductShowcase";
import ShopSections from "../components/homePage/ShopSections";
import Support from "../components/Support";

export default function Home() {
  return (
    <>
      <Header />
      <main id="inicio">
        <FeaturedImages />
        <ProductShowcase />

        <Container>
          <ShopSections />
          <About />
          <Support />
        </Container>
      </main>
      <Footer />
    </>
  );
}
