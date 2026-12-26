import { Container } from "../Container";
import Footer from "../Footer";
import Header from "../Header";
import { ProductGridSkeleton } from "../ProductSkeleton";

type CatalogSkeletonProps = {
  hero?: boolean;
};

const FILTER_ROWS = [
  { label: "w-16", chips: ["w-16", "w-28", "w-24", "w-24", "w-20", "w-28"] },
  { label: "w-16", chips: ["w-9", "w-9", "w-9", "w-9", "w-9", "w-16"] },
  { label: "w-16", chips: ["w-24", "w-24", "w-20", "ml-auto w-20", "w-24", "w-28", "w-24"] },
];

export default function CatalogSkeleton({ hero }: CatalogSkeletonProps) {
  return (
    <>
      <Header />
      <main className="pb-24 pt-4" aria-busy="true">
        <Container>
          <div className="animate-pulse motion-reduce:animate-none" aria-hidden="true">
            {hero ? (
              <div className="mx-auto mb-16 flex w-full max-w-2xl flex-col items-center">
                <div className="h-28 w-[min(100%,30rem)] rounded-md bg-foreground/10 sm:h-32" />
                <div className="-mt-12 min-h-20 w-[min(82%,24rem)] rounded-md border-2 border-border bg-background sm:-mt-14 sm:min-h-24" />
              </div>
            ) : null}

            <div className="flex flex-col gap-3 border-b border-border pb-6">
              <div className="h-2.5 w-24 bg-foreground/10" />
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div className="h-8 w-56 bg-foreground/10" />
                <div className="h-2.5 w-20 bg-foreground/10" />
              </div>
            </div>

            <div className="space-y-6 border-y border-border py-6">
              {FILTER_ROWS.map((row, rowIndex) => (
                <div key={rowIndex} className="flex flex-wrap items-center gap-x-3 gap-y-3">
                  <div className={`h-2.5 ${row.label} bg-foreground/10`} />
                  {row.chips.map((width, index) => (
                    <div
                      key={index}
                      className={`h-9 ${width} rounded-sm bg-foreground/10`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <section className="pt-10" aria-hidden="true">
            <ProductGridSkeleton />
          </section>
        </Container>
      </main>
      <Footer />
    </>
  );
}
