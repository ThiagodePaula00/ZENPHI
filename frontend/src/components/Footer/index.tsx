"use client";

import Link from "next/link";

const legalLinks = [
  { label: "Suporte", href: "/suporte" },
  { label: "Política de privacidade", href: "/privacidade" },
  { label: "Política de cookies", href: "/privacidade#cookies" },
  { label: "Termos de uso", href: "/termos" },
];

export default function Footer() {
  return (
    <footer className="bg-dark-surface px-[clamp(24px,8vw,153px)] text-white">
      <div className="flex flex-col gap-6 border-t border-white/15 py-7 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="#inicio"
          aria-label="ZENϕ, início"
          className="inline-flex w-fit text-white transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          onClick={(event) => {
            event.preventDefault();
            window.scrollTo({
              top: 0,
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
            });
          }}
        >
          <span
            className="block size-8 bg-current mask-contain mask-center mask-no-repeat mask-[url('/icon.svg')]"
            aria-hidden="true"
          />
        </Link>

        <nav aria-label="Informações e ajuda">
          <ul className="flex flex-wrap gap-x-6 gap-y-3 text-xs text-white/65 sm:justify-end">
            {legalLinks.map(({ label, href }) => (
              <li key={label}>
                <Link
                  className="underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                  href={href}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
