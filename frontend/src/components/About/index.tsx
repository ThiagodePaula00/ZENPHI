export default function About() {
  return (
    <section
      className="mx-auto max-w-3xl pt-6 pb-[clamp(2rem,4vw,4rem)] text-center font-serif"
      aria-labelledby="about-title"
    >
        <h2
          id="about-title"
          className="font-bold text-[clamp(2rem,4vw,3.5rem)] leading-tight"
        >
        Quem Somos
      </h2>
      <div className="mt-8 space-y-5 text-sm leading-7 text-foreground-muted md:text-base md:leading-8">
        <p>
          A ZENϕ nasceu de uma ideia simples: criar peças que acompanham a vida real e deixam cada pessoa 
          livre para expressar sua identidade visual. O que começou como uma idade de misturar refências 
          gregas e subculturas tornou-se um projeto com vida que desenha seu próprio futuro.
        </p>
        <p>
          Hoje, reunimos referências urbanas, formas marcantes, alta qualidade com preços justos e 
          conforto em coleções pensadas para durar além de uma estação. Seguimos em movimento, aprendendo com 
          cada história e criando novas maneiras de vestir a sua.
        </p>
      </div>
    </section>
  );
}