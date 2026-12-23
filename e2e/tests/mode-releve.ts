// Lot param-3 (D-382) : relevé des couleurs calculées d'un écran (SMB-5). Aucune classe dans les clés : le relevé
// survit à la migration des classes. Une clé = balise, rôle, texte court, rang parmi les clés identiques.
import type { Page } from '@playwright/test';

export type Releve = Record<string, Record<string, string>>;

const SELECTEUR =
  'body, aside, aside nav, aside a, main, main > header, h1, h2, h3, label, a, button, input, select, textarea, ' +
  'table, thead, th, tbody tr, td, [role=tab], [role=status], [role=alert], svg, svg rect, svg line, svg path, svg text';
const PROPRIETES = [
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'outlineColor',
  'boxShadow',
  'fill',
  'stroke',
] as const;

/** Relève les couleurs calculées d'un échantillon d'éléments visibles de l'écran courant. */
export async function releverEcran(page: Page): Promise<Releve> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(
    ({ selecteur, proprietes }) => {
      const sortie: Record<string, Record<string, string>> = {};
      const rangs = new Map<string, number>();
      const parBalise = new Map<string, number>();
      for (const el of Array.from(document.querySelectorAll(selecteur))) {
        // La commande du mode n'existe pas dans la référence (relevée avant la migration) : écartée du relevé.
        if (el.closest('[role=group][aria-label="Mode d’affichage"]')) continue;
        // Bouton « Changer de projet » du titre de la fiche (D-437) : absent de la référence, écarté (SMB-5-r6).
        if (el.closest('h1 [title="Changer de projet"]')) continue;
        // Bouton « Ouvrir le sélecteur » des champs de date (D-473) : absent de la référence, écarté (SMB-5-r7).
        if (el.closest('[title="Ouvrir le sélecteur"]')) continue;
        // Menu « Préférences » (D-500) : bouton absent de la référence, écarté ; son contenu y figure (SMB-5-r8).
        if (el.closest('aside [aria-expanded]')) continue;
        // Boutons de repli du Gantt d'un projet (D-504) : absents de la référence, écartés (SMB-5-r10).
        if (el.closest('[aria-label="Tableau du Gantt"] [aria-expanded]')) continue;
        const r = el.getBoundingClientRect();
        if (el.tagName !== 'BODY' && (r.width === 0 || r.height === 0)) continue;
        const balise = el.tagName.toLowerCase();
        const svg = el instanceof SVGElement && balise !== 'svg';
        if (svg) {
          const n = parBalise.get(balise) ?? 0;
          if (n >= 40) continue;
          parBalise.set(balise, n + 1);
        }
        // Une date dans le texte (« Dernier calcul : JJ/MM/AAAA à … ») change chaque jour : clé stable (SMB-5-r2).
        const texte = (el.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 30)
          .replace(/(Dernier calcul : )\d{4}\/\d{2}\/\d{2}/, '$1AAAA/MM/JJ');
        const base = `${balise}|${el.getAttribute('role') ?? ''}|${texte}`;
        const rang = rangs.get(base) ?? 0;
        rangs.set(base, rang + 1);
        const cs = getComputedStyle(el);
        const valeurs: Record<string, string> = {};
        for (const p of proprietes) valeurs[p] = cs[p];
        sortie[`${base}#${rang}`] = valeurs;
      }
      return sortie;
    },
    { selecteur: SELECTEUR, proprietes: [...PROPRIETES] },
  );
}
