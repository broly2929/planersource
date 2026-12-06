import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAIRES_CENTRE, ROLES_FONDS_CENTRE } from '@planersource/engine';

/*
 * Lot param-4 (D-388), CLR-30 : garde-fou de D-387 (1). Un rôle de texte, de lien, d'état ou de trait qui s'affiche
 * sur un des quatre fonds teintés (`fond`, `surface`, `surface-alt`, `surface-entete`) doit figurer dans la liste des
 * paires de `PAIRES_CENTRE` (règle `contraste_centre`). Relevé par la même méthode que D-387 (1) : une même chaîne de
 * classes (`className`) qui porte un fond teinté (`bg-` ou `fill-`) et un rôle ; et, par fichier, les rôles qui ne
 * s'affichent jamais sur un fond teinté (`success`, `info`).
 */
const SRC = join(import.meta.dirname, '../src');

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? fichiers(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

const FOND = new RegExp(
  `(?:^|[\\s"'\`:])(?:[a-z-]+:)*(?:bg|fill)-(${[...ROLES_FONDS_CENTRE].sort((a, b) => b.length - a.length).join('|')})(?![\\w-])`,
  'g',
);
const ROLE =
  /(?:^|[\s"'`:])(?:[a-z-]+:)*(text|fill|stroke|border|ring|decoration)-(texte-fort|texte-second|texte-aide|texte-discret|texte-desactive|texte|accent|danger|flag|warning|success|info|barre-gantt|gantt-[a-z-]+)(?![\w-])/g;

/** Rôle de classe -> rôle de la liste ; les rôles `texte-desactive` (exempté, WCAG 1.4.3) et `texte-inverse` sont hors liste. */
const VERS_LISTE: Record<string, string> = {
  'barre-gantt': 'barres_gantt',
};
const EXEMPTES = new Set(['texte-desactive']);
// Rôles d'état ou de texte coloré : jamais sur un fond teinté (D-387 (1)), sauf sur leur propre fond d'état.
const JAMAIS = new Set(['success', 'info']);
// Fichiers où `success` ou `info` s'affichent sur leur fond d'état (`*-bg`), non sur un fond teinté (relevé D-387 (1)).
const SUR_FOND_D_ETAT = new Set([
  'components/Badge.tsx',
  'components/Layout.tsx',
  'screens/Parametres.tsx',
]);

describe('garde-fou de la teinte du centre (CLR-30)', () => {
  it('CLR-30 : tout rôle sous un fond teinté figure dans la liste des paires ; `success` et `info` jamais sur un fond teinté', () => {
    // Un trait (`stroke-`, `fill-`, `border-`, `ring-`) d'accent ou d'avertissement est la paire « trait » de la liste.
    const autorise = (fond: string, role: string, prefixe: string): boolean => {
      const trait = prefixe !== 'text';
      const cherche =
        trait && role === 'accent'
          ? 'trait-accent'
          : trait && role === 'warning'
            ? 'trait-warning'
            : (VERS_LISTE[role] ?? role);
      return PAIRES_CENTRE.some((p) => p.fond === fond && p.role === cherche);
    };
    const fautes: string[] = [];
    for (const f of fichiers(SRC)) {
      const nom = relative(SRC, f);
      const s = readFileSync(f, 'utf8');
      const chaines = s.match(/(["'`])(?:(?!\1)[^\\\n]|\\.)*?\1/g) ?? [];
      for (const c of chaines) {
        const fonds = new Set([...c.matchAll(FOND)].map((m) => m[1]!));
        if (fonds.size === 0) continue;
        for (const m of c.matchAll(ROLE)) {
          const role = m[2]!;
          if (EXEMPTES.has(role)) continue;
          for (const fond of fonds) {
            if (!autorise(fond, role, m[1]!))
              fautes.push(`${nom} : ${role} sur ${fond} (« ${c.slice(0, 60)} »)`);
          }
        }
      }
      if (!SUR_FOND_D_ETAT.has(nom) && FOND.test(s)) {
        FOND.lastIndex = 0;
        for (const m of s.matchAll(ROLE)) {
          if (JAMAIS.has(m[2]!)) fautes.push(`${nom} : ${m[2]} dans un fichier à fond teinté`);
        }
      }
      FOND.lastIndex = 0;
    }
    expect(fautes).toEqual([]);
  });

  it('CLR-31 : le détecteur lit un rôle absent de la liste (cas fautif)', () => {
    const c = 'bg-surface-entete text-success';
    const fonds = [...c.matchAll(FOND)].map((m) => m[1]);
    const roles = [...c.matchAll(ROLE)].map((m) => m[2]);
    expect(fonds).toEqual(['surface-entete']);
    expect(roles).toEqual(['success']);
    expect(PAIRES_CENTRE.some((p) => p.fond === 'surface-entete' && p.role === 'success')).toBe(
      false,
    );
  });
});
