const GRID_CLASSES =
  "grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-16 lg:grid-cols-3 xl:grid-cols-4";

export function ProductCardSkeleton() {
  return (
    <div
      className="animate-pulse motion-reduce:animate-none"
      aria-hidden="true"
    >
      <div className="aspect-4/5 w-full rounded-md bg-foreground/10" />
      <div className="mt-4 flex flex-col gap-2">
        <div className="h-3 w-3/4 bg-foreground/10" />
        <div className="h-3 w-1/3 bg-foreground/10" />
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul className={GRID_CLASSES} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <ProductCardSkeleton />
        </li>
      ))}
    </ul>
  );
}
