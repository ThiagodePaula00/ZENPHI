import SectionHeading from "./SectionHeading";

const categories = ["Camisas", "Moletoms", "Calças", "Shorts", "Acessórios"];

export default function ExploreSection() {
  return (
    <section
      id="explore"
      className="space-y-7 py-10 md:space-y-9 md:py-12"
      aria-labelledby="explore-title"
    >
      <SectionHeading
        title="Principais items"
        titleId="explore-title"
        href="#explore-products"
      />

      <nav aria-label="Categorias para explorar">
        <ul className="flex flex-wrap items-center gap-2">
          {categories.map((category) => (
            <li key={category}>
              <a
                className="inline-flex min-h-9 items-center border border-border px-3 text-xs uppercase tracking-wide no-underline transition-colors hover:border-foreground hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                href="#"
              >
                {category}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div
        id="explore-products"
        className="min-h-[clamp(16rem,32vw,26rem)]"
        aria-hidden="true"
      />
    </section>
  );
}
