import { Container } from "../Container";
import Footer from "../Footer";
import Header from "../Header";

export default function ProductDetailSkeleton() {
  return (
    <>
      <Header />
      <main className="pb-32 pt-4 lg:pb-20" aria-busy="true">
        <Container>
          <div className="animate-pulse motion-reduce:animate-none" aria-hidden="true">
            <div className="mb-8 h-2.5 w-64 bg-foreground/10" />

            <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
              <div className="grid grid-cols-[3rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-4">
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 4 }, (_, index) => (
                    <div
                      className="aspect-square w-full rounded-sm bg-foreground/10"
                      key={index}
                    />
                  ))}
                </div>
                <div className="aspect-4/5 w-full rounded-md bg-foreground/10" />
              </div>

              <div>
                <div className="h-2.5 w-24 bg-foreground/10" />
                <div className="mt-4 flex flex-col gap-3">
                  <div className="h-8 w-3/4 bg-foreground/10" />
                  <div className="h-8 w-1/2 bg-foreground/10" />
                </div>

                <div className="mt-5 flex items-baseline gap-3">
                  <div className="h-5 w-32 bg-foreground/10" />
                  <div className="h-4 w-24 bg-foreground/10" />
                </div>

                <div className="mt-8">
                  <div className="flex items-baseline justify-between">
                    <div className="h-2.5 w-20 bg-foreground/10" />
                    <div className="h-2.5 w-10 bg-foreground/10" />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {Array.from({ length: 6 }, (_, index) => (
                      <div className="size-11 rounded-sm bg-foreground/10" key={index} />
                    ))}
                  </div>
                </div>

                <div className="mt-6">
                  <div className="h-2.5 w-12 bg-foreground/10" />
                  <div className="mt-3 flex flex-wrap gap-3">
                    {Array.from({ length: 2 }, (_, index) => (
                      <div className="h-8 w-24 rounded-sm bg-foreground/10" key={index} />
                    ))}
                  </div>
                </div>

                <div className="mt-6 h-3 w-36 bg-foreground/10" />
                <div className="mt-4 h-11 w-full rounded-full bg-foreground/10" />

                <div className="mt-10 border-y border-border py-4">
                  <div className="h-3 w-24 bg-foreground/10" />
                  <div className="mt-4 flex flex-col gap-2">
                    <div className="h-3 w-full bg-foreground/10" />
                    <div className="h-3 w-5/6 bg-foreground/10" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Container>
      </main>
      <Footer />
    </>
  );
}
