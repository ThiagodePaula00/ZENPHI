import type { ReactNode } from "react";

import { Container } from "../Container";
import Footer from "../Footer";
import Header from "../Header";

type ServicePageProps = {
  title: string;
  caption: string;
  align?: "center" | "start";
  children?: ReactNode;
};

export default function ServicePage({
  title,
  caption,
  align = "center",
  children,
}: ServicePageProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 flex-col pb-16 pt-4">
        <Container>
          <header className="mx-auto w-full max-w-4xl">
            <h1 className="text-center text-[clamp(1.25rem,6vw,1.75rem)] font-bold uppercase leading-tight tracking-[0.06em] sm:text-[clamp(1.75rem,4vw,3rem)] sm:tracking-[0.12em]">
              {title}
            </h1>
            <p className="mt-3 border-t border-border pt-2 text-right text-[0.65rem] uppercase tracking-[0.14em] text-foreground-muted">
              {caption}
            </p>
          </header>
        </Container>

        {children ? (
          <section
            className={`mt-14 flex flex-1 justify-center ${
              align === "start" ? "items-start" : "items-center"
            }`}
            aria-live="polite"
          >
            <Container>
              <div className="mx-auto w-full max-w-4xl">{children}</div>
            </Container>
          </section>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}
