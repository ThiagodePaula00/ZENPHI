import { IconFilter } from "@tabler/icons-react";

import { Container } from "../Container";
import Footer from "../Footer";
import Header from "../Header";

type CategoryPageProps = {
  title: string;
};

export default function CategoryPage({ title }: CategoryPageProps) {
  return (
    <>
      <Header />
      <main className="pb-16 pt-4">
        <Container>
          <section
            className="mx-auto mb-16 flex w-full max-w-2xl flex-col items-center"
            aria-label={`Destaque de ${title}`}
          >
            <div
              className="h-28 w-[min(100%,30rem)] bg-foreground sm:h-32"
              aria-hidden="true"
            />
            <div className="-mt-12 flex min-h-20 w-[min(82%,24rem)] items-center justify-center border-2 border-foreground bg-background px-5 text-center text-[clamp(1.25rem,4vw,2rem)] font-bold uppercase tracking-[0.12em] sm:-mt-14 sm:min-h-24">
              {title}
            </div>
          </section>

          <section aria-labelledby="category-title" className="space-y-8">
            <div className="space-y-4">
              <h1
                id="category-title"
                className="text-[clamp(1.5rem,3vw,2.25rem)] font-bold uppercase leading-tight tracking-[0.12em]"
              >
                {title}
              </h1>
              <a
                className="inline-flex min-h-9 items-center gap-2 border border-foreground px-2.5 text-xs uppercase tracking-wide no-underline transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                href="#"
                aria-label={`Filtrar ${title.toLocaleLowerCase("pt-BR")}`}
              >
                <IconFilter size={18} stroke={1.5} aria-hidden="true" />
                <span>Filtrar</span>
              </a>
            </div>

            <div
              className="min-h-[clamp(18rem,38vw,32rem)]"
              aria-label={`Produtos de ${title.toLocaleLowerCase("pt-BR")}`}
            />
          </section>
        </Container>
      </main>
      <Footer />
    </>
  );
}
