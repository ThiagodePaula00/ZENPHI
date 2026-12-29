import type { ReactNode } from "react";

export type InfoLink = {
  id: string;
  label: string;
};

export function InfoNav({
  links,
  label = "Nesta página",
}: {
  links: InfoLink[];
  label?: string;
}) {
  return (
    <nav
      aria-label={label}
      className="mb-10 rounded-xl border border-border bg-foreground/[0.03] p-5"
    >
      <p className="text-[0.6rem] uppercase tracking-[0.16em] text-foreground-muted">
        Nesta página
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {links.map((link) => (
          <li key={link.id}>
            <a
              className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              href={`#${link.id}`}
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function InfoSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-28 border-t border-border pt-8"
    >
      <h2
        id={`${id}-title`}
        className="text-sm font-bold uppercase tracking-[0.16em] text-foreground"
      >
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-sm leading-7 text-foreground-muted [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
      <p className="mt-5 flex items-start gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-[0.62rem] leading-relaxed text-foreground-muted">
        <span aria-hidden="true">*</span>
        <span>
          Aviso de projeto fictício: este trecho foi inventado para a
          demonstração da ZENϕ e não representa um documento jurídico nem um
          compromisso real.
        </span>
      </p>
    </section>
  );
}
