// Détecteur du garde-fou de couleurs (lot param-3, D-382 ; SPEC §8 point 7, D-378 (0)). Cherche, dans un texte
// source, toute couleur qui ne passe pas par une variable sémantique : classe Tailwind de palette nommée, `white`,
// `black`, valeur arbitraire de couleur, couleur littérale. Permis : `transparent`, `current`, classes sémantiques,
// `var(--…)`.
const PREFIXES =
  '(?:bg|text|border|border-[xytblrse]|fill|stroke|ring|ring-offset|outline|divide|from|via|to|shadow|accent|caret|decoration|placeholder|inset-shadow|drop-shadow)';
const PALETTES =
  '(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)';

const MOTIFS: { nom: string; re: RegExp }[] = [
  {
    nom: 'palette nommée',
    re: new RegExp(
      `(?<![\\w-])${PREFIXES}-${PALETTES}-\\d{2,3}(?:/[\\w.\\[\\]%]+)?(?![\\w-])`,
      'g',
    ),
  },
  {
    nom: 'white ou black',
    re: new RegExp(`(?<![\\w-])${PREFIXES}-(?:white|black)(?:/[\\w.\\[\\]%]+)?(?![\\w-])`, 'g'),
  },
  {
    nom: 'valeur arbitraire de couleur',
    re: new RegExp(
      `(?<![\\w-])${PREFIXES}-\\[(?:#|rgb|hsl|oklch|oklab|color|lab|lch|white|black)[^\\]]*\\]`,
      'g',
    ),
  },
  { nom: 'couleur hexadécimale', re: /#[0-9a-fA-F]{3,8}(?![\w-])/g },
  { nom: 'notation fonctionnelle', re: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g },
];

export interface CouleurBrute {
  nom: string;
  texte: string;
  ligne: number;
}

export function trouverCouleursBrutes(source: string): CouleurBrute[] {
  const trouvees: CouleurBrute[] = [];
  for (const { nom, re } of MOTIFS) {
    for (const m of source.matchAll(re)) {
      const ligne = source.slice(0, m.index).split('\n').length;
      trouvees.push({ nom, texte: m[0], ligne });
    }
  }
  return trouvees;
}
