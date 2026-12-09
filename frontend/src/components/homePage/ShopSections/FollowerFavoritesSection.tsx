import Image from "next/image";

const favorites = [
  {
    src: "/images/ImageSections/Featured3.jpg",
    alt: "Tênis Clássicos em cenário natalino",
    caption: "Legenda1",
  },
  {
    src: "/images/ImageSections/Featured2.jpg",
    alt: "Tênis UltraRange em cenário natalino",
    caption: "Legenda2",
  },
  {
    src: "/images/ImageSections/Featured1.jpg",
    alt: "Tênis da Edição Limitada em cenário natalino",
    caption: "Legenda3",
  },
];

export default function FollowerFavoritesSection() {
  return (
    <section
      className="space-y-3 py-8"
      aria-labelledby="queridinhos-title"
    >
      <h2
        id="queridinhos-title"
        className="text-xl font-bold leading-tight md:text-2xl"
      >
        Queridinhos dos seguidores
      </h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {favorites.map((favorite) => (
          <figure key={favorite.src} className="min-w-0">
            <a
              href="#"
              aria-label={favorite.alt}
              className="group block no-underline"
            >
              <div className="relative aspect-square overflow-hidden">
                <Image
                  src={favorite.src}
                  alt={favorite.alt}
                  fill
                  sizes="(max-width: 639px) 100vw, 33vw"
                  className="object-cover transition-[scale,rotate] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 group-hover:rotate-2"
                />
              </div>
              <span className="block pt-1.5 text-sm font-normal transition-[font-weight] group-hover:font-bold">
                {favorite.caption}
              </span>
            </a>
          </figure>
        ))}
      </div>
    </section>
  );
}
