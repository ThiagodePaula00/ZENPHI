/**
 * Pure helpers for catalog text search: accent/case normalization, color
 * detection and tolerant matching (prefix and small typos).
 */

const STOPWORDS = new Set([
  'a',
  'o',
  'as',
  'os',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'com',
  'para',
  'por',
  'um',
  'uma',
]);

const COLOR_ALIASES: Record<string, string> = {
  preto: 'Preto',
  preta: 'Preto',
  pretos: 'Preto',
  pretas: 'Preto',
  branco: 'Branco',
  branca: 'Branco',
  brancos: 'Branco',
  brancas: 'Branco',
  azul: 'Azul',
  azuis: 'Azul',
  'azul claro': 'Azul claro',
  'azul clara': 'Azul claro',
  bege: 'Bege',
  beges: 'Bege',
  rosa: 'Rosa',
  rosas: 'Rosa',
  marinho: 'Marinho',
  navy: 'Marinho',
  'off white': 'Off White',
  offwhite: 'Off White',
  cinza: 'Cinza',
  cinzas: 'Cinza',
  verde: 'Verde',
  verdes: 'Verde',
  vermelho: 'Vermelho',
  vermelha: 'Vermelho',
  vermelhos: 'Vermelho',
  vermelhas: 'Vermelho',
  amarelo: 'Amarelo',
  amarela: 'Amarelo',
  laranja: 'Laranja',
  laranjas: 'Laranja',
  roxo: 'Roxo',
  roxa: 'Roxo',
  lilas: 'Lilás',
  vinho: 'Vinho',
  caqui: 'Caqui',
  khaki: 'Caqui',
};

/** Lowercase, no accents, punctuation collapsed to single spaces. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i++) {
    const current = [i];

    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;

      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost,
      );
    }

    previous = current;
  }

  return previous[b.length];
}

export type ParsedSearchQuery = {
  terms: string[];
  color: string | null;
};

/**
 * Splits the raw query into name terms and an optional color phrase.
 * Known colors from the catalog are recognized, plus common color aliases.
 */
export function parseSearchQuery(
  raw: string,
  knownColors: string[] = [],
): ParsedSearchQuery {
  const tokens = normalizeText(raw).split(' ').filter(Boolean);
  const colorPhrases = new Map<string, string>();

  for (const color of knownColors) {
    const key = normalizeText(color);

    if (key) colorPhrases.set(key, color);
  }

  for (const [alias, canonical] of Object.entries(COLOR_ALIASES)) {
    if (!colorPhrases.has(alias)) colorPhrases.set(alias, canonical);
  }

  let color: string | null = null;
  const terms: string[] = [];
  let index = 0;

  while (index < tokens.length) {
    if (!color) {
      let matched = false;

      for (let length = Math.min(3, tokens.length - index); length >= 1; length--) {
        const phrase = tokens.slice(index, index + length).join(' ');
        const canonical = colorPhrases.get(phrase);

        if (canonical) {
          color = canonical;
          index += length;
          matched = true;
          break;
        }
      }

      if (matched) continue;
    }

    const token = tokens[index];

    index += 1;

    if (STOPWORDS.has(token) || token.length < 2) continue;

    terms.push(token);
  }

  return { terms, color };
}

function wordScore(term: string, word: string): number | null {
  if (word === term) return 0;
  if (word.startsWith(term)) return 1;
  if (term.length >= 4 && word.length >= 3 && term.startsWith(word)) return 1.5;

  const threshold = term.length >= 6 ? 2 : term.length >= 4 ? 1 : 0;

  if (threshold === 0) return null;

  const distance = levenshtein(term, word);

  if (distance <= threshold) return 2 + distance;

  // Typos in a prefix of a longer word ("camists" -> "camiset...").
  if (word.length > term.length) {
    const prefixDistance = levenshtein(term, word.slice(0, term.length));

    if (prefixDistance <= threshold) return 2.5 + prefixDistance;
  }

  return null;
}

/** Lower is better; null means the product does not match all terms. */
export function scoreProductName(
  productName: string,
  terms: string[],
): number | null {
  if (terms.length === 0) return 0;

  const words = normalizeText(productName).split(' ').filter(Boolean);
  let total = 0;

  for (const term of terms) {
    let best: number | null = null;

    for (const word of words) {
      const score = wordScore(term, word);

      if (score !== null && (best === null || score < best)) best = score;
    }

    if (best === null) return null;

    total += best;
  }

  return total;
}

/** "azul" matches "Azul" and "Azul claro", but not the other way around. */
export function colorsMatch(variantColor: string, wanted: string): boolean {
  const variant = normalizeText(variantColor);
  const target = normalizeText(wanted);

  return variant === target || variant.startsWith(`${target} `);
}
