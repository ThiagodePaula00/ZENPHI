"use client";

import { useEffect } from "react";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center px-6 py-16 text-center">
      <section className="flex w-full max-w-xl flex-col items-center">
        <div className="mb-10 flex w-full flex-col items-center">
          <div
            className="h-24 w-[min(100%,28rem)] rounded-md bg-foreground sm:h-28"
            aria-hidden="true"
          />
          <div className="-mt-10 flex min-h-18 w-[min(82%,22rem)] items-center justify-center rounded-md border-2 border-foreground bg-background px-5 text-2xl font-bold uppercase tracking-[0.12em] sm:-mt-12 sm:min-h-22 sm:text-3xl">
            Ocorreu um erro
          </div>
        </div>

        <h1 className="text-lg font-bold uppercase tracking-[0.08em]">
          Não foi possível carregar esta página
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-foreground-muted">
          Tente novamente. Se o problema continuar, volte à página inicial.
        </p>
        <button
          className="mt-7 inline-flex min-h-10 items-center justify-center rounded-sm border border-foreground px-4 text-xs uppercase tracking-wide transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          onClick={reset}
          type="button"
        >
          Tentar novamente
        </button>
      </section>
    </main>
  );
}
