import Link from "next/link";
import type { ReactNode } from "react";

type EmailActionPageProps = {
  title: string;
  caption: string;
  children?: ReactNode;
};

export default function EmailActionPage({
  title,
  caption,
  children,
}: EmailActionPageProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-16 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-background p-8 text-center">
        <Link
          href="/"
          aria-label="ZENϕ, página inicial"
          className="inline-flex justify-center text-foreground transition-opacity hover:opacity-70"
        >
          <span
            className="block aspect-854/369 h-7 bg-current mask-contain mask-center mask-no-repeat mask-[url('/logo.svg')]"
            aria-hidden="true"
          />
        </Link>
        <h1 className="mt-6 text-[clamp(1.3rem,4vw,1.9rem)] font-bold uppercase leading-tight tracking-[0.08em]">
          {title}
        </h1>
        <p className="mt-2 text-[0.65rem] uppercase tracking-[0.14em] text-foreground-muted">
          {caption}
        </p>
        <div className="mt-8 text-sm leading-relaxed">{children}</div>
      </div>
    </main>
  );
}
