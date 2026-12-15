import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6 py-16 text-center">
      <section className="flex w-full max-w-xl flex-col items-center">
        <div className="mb-10 flex w-full flex-col items-center">
          <div
            className="h-24 w-[min(100%,28rem)] rounded-md bg-foreground sm:h-28"
            aria-hidden="true"
          />
          <div className="-mt-10 flex min-h-18 w-[min(82%,22rem)] items-center justify-center rounded-md border-2 border-foreground bg-background px-5 text-3xl font-bold tracking-[0.12em] sm:-mt-12 sm:min-h-22 sm:text-4xl">
            404
          </div>
        </div>

        <h1 className="text-lg font-bold uppercase tracking-[0.08em]">
          Página não encontrada
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-foreground-muted">
          O endereço pode estar incorreto ou a página não está mais disponível.
        </p>
        <Link
          data-press-feedback
          className="mt-7 inline-flex min-h-10 items-center justify-center border border-foreground px-4 text-xs uppercase tracking-wide no-underline transition-colors hover:bg-foreground hover:text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground rounded-md"
          href="/"
        >
          Voltar ao início
        </Link>
      </section>
    </main>
  );
}
