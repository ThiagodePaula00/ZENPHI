import { IconStar, IconStarFilled } from "@tabler/icons-react";

export function Stars({ rating, onChange }: { rating: number; onChange?: (rating: number) => void }) {
  const rounded = Math.round(rating * 2) / 2;
  return (
    <div className="inline-flex items-center gap-1" aria-label={onChange ? "Escolher nota" : `${rating.toLocaleString("pt-BR")} de 5 estrelas`} role={onChange ? "group" : "img"}>
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.max(0, Math.min(1, rounded - index));
        return (
          <span key={index} className="relative inline-flex size-6 text-foreground">
            <IconStar className="size-6 text-foreground-muted" stroke={1.5} aria-hidden="true" />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }} aria-hidden="true">
              <IconStarFilled className="size-6 max-w-none" aria-hidden="true" />
            </span>
            {onChange && (index === 0 ? [1] : [0.5, 1]).map((part) => (
              <button
                key={part}
                type="button"
                className={`absolute inset-y-0 cursor-pointer rounded-sm focus-visible:outline-2 ${index === 0 ? "inset-x-0" : part === 0.5 ? "left-0 w-1/2" : "right-0 w-1/2"}`}
                aria-label={`Avaliar com ${(index + part).toLocaleString("pt-BR")} ${index + part === 1 ? "estrela" : "estrelas"}`}
                aria-pressed={rating === index + part}
                onClick={() => onChange(index + part)}
              />
            ))}
          </span>
        );
      })}
    </div>
  );
}
