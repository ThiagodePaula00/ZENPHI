const message = "Ofertas especiais • Novidades selecionadas • Condições especiais";
const messages = Array.from({ length: 4 }, () => message);

export default function OfferMarquee() {
  return (
    <section
      id="ofertas"
      className="offer-marquee overflow-hidden bg-red-700 py-2 text-white"
      aria-label="Ofertas"
    >
      <p className="sr-only">
        Ofertas especiais, novidades selecionadas e condições especiais.
      </p>
      <div className="offer-marquee__track flex w-max" aria-hidden="true">
        {[0, 1].map((group) => (
          <div
            key={group}
            className="flex shrink-0 items-center"
          >
            {messages.map((item, index) => (
              <span
                key={`${group}-${index}`}
                className="px-5 text-[0.58rem] uppercase tracking-[0.16em]"
              >
                {item}
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
