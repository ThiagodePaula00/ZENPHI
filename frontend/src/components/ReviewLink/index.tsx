import Link from "next/link";

import { reviewHref } from "../../lib/orders";

export default function ReviewLink({ item, plural = false }: {
  item: { id: string; productSlug: string };
  plural?: boolean;
}) {
  return (
    <Link data-press-feedback href={reviewHref(item)}
      className="inline-flex min-h-10 w-fit shrink-0 items-center justify-center rounded-full border border-[#141719] bg-[#141719] px-5 text-[0.62rem] uppercase tracking-[0.16em] text-white no-underline transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
      {plural ? "Avaliar produtos" : "Avaliar produto"}
    </Link>
  );
}
