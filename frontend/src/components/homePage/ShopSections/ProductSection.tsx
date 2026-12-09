import SectionHeading from "./SectionHeading";

type ProductSectionProps = {
  id: string;
  title: string;
};

export default function ProductSection({ id, title }: ProductSectionProps) {
  return (
    <section
      id={id}
      className="space-y-7 py-10 md:space-y-9 md:py-12"
      aria-labelledby={`${id}-title`}
    >
      <SectionHeading
        title={title}
        titleId={`${id}-title`}
        href={`#${id}-products`}
      />
      <div
        id={`${id}-products`}
        className="min-h-[clamp(16rem,32vw,26rem)]"
        aria-hidden="true"
      />
    </section>
  );
}
