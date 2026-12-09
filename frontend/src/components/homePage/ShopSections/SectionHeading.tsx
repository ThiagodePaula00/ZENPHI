type SectionHeadingProps = {
  title: string;
  href: string;
  titleId: string;
};

export default function SectionHeading({
  title,
  href,
  titleId,
}: SectionHeadingProps) {
  return (
    <div className="flex items-start justify-between gap-6">
      <h2
        id={titleId}
        className="text-[clamp(1.25rem,2vw,1.8rem)] font-bold uppercase leading-tight tracking-[0.12em]"
      >
        {title}
      </h2>
      <a
        className="shrink-0 pt-1 text-xs font-semibold uppercase underline underline-offset-4 transition-opacity hover:opacity-60"
        href={href}
      >
        Ver tudo
      </a>
    </div>
  );
}
