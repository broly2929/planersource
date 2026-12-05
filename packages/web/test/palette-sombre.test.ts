import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rapportContraste } from '@planersource/engine';

/*
 * Lot param-3 (D-382) : contrastes de la palette sombre (SPEC §8 « Paramètres (param, D-374) » point 7), CTR-8 à
 * CTR-10. Les rapports attendus sont recopiés de D-377 (3) (WCAG 2.x, deux décimales), jamais recalculés ici ; les
 * valeurs de la palette sont lues dans le bloc sombre de `index.css`.
 */
const SRC = join(import.meta.dirname, '../src');
const css = readFileSync(join(SRC, 'index.css'), 'utf8');

/** Valeurs `--color-<rôle>` du bloc `[data-mode='sombre']`. */
function paletteSombre(): Record<string, string> {
  const debut = css.search(/\[data-mode=['"]sombre['"]\]\s*\{/);
  expect(debut, 'bloc [data-mode="sombre"] dans index.css').toBeGreaterThanOrEqual(0);
  const bloc = css.slice(debut, css.indexOf('}', debut));
  const sortie: Record<string, string> = {};
  for (const m of bloc.matchAll(/--(?:color-)?([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g))
    sortie[m[1]!] = m[2]!;
  return sortie;
}

type Paire = [string, string, number];

// D-377 (3) : texte et accent, seuil 4,5:1.
const TEXTE: Paire[] = [
  ['texte', 'fond', 17.17],
  ['texte', 'surface', 15.82],
  ['texte', 'surface-forte', 11.52],
  ['texte', 'accent-bg', 10.45],
  ['texte-second', 'surface', 11.82],
  ['texte-aide', 'surface', 8.93],
  ['texte-aide', 'fond-sans-ressource', 6.9],
  ['texte-discret', 'surface', 6.7],
  ['texte-discret', 'fond-sans-ressource', 5.17],
  ['accent', 'surface', 6.85],
  ['accent', 'fond-sans-ressource', 5.29],
  ['accent', 'accent-bg', 4.52],
  ['texte-inverse', 'accent', 7.36],
  ['texte-inverse', 'accent-hover', 10.38],
  ['texte-inverse', 'danger', 6.77],
  ['texte-inverse', 'success', 10.74],
  ['texte-inverse', 'warning', 12.23],
  ['flag', 'surface', 6.47],
  ['flag', 'flag-bg', 5.84],
  ['flag', 'fond-sans-ressource', 5.0],
  ['danger', 'surface', 6.29],
  ['danger', 'danger-bg', 6.07],
  ['danger', 'fond-sans-ressource', 4.86],
  ['info', 'surface', 8.13],
  ['info', 'info-bg', 6.48],
  ['success', 'success-bg', 8.55],
  ['warning', 'warning-bg', 8.72],
  ['texte', 'info-bg', 12.61],
  ['texte', 'flag-bg', 14.28],
  ['texte', 'avenir-bg', 14.53],
];
// D-377 (3) : barres et bordures d'état, seuil 3:1.
const BARRES: Paire[] = [
  ['gantt-parent', 'surface', 10.55],
  ['gantt-parent', 'gantt-absence', 5.93],
  ['gantt-sous-projet', 'surface', 5.63],
  ['gantt-sous-projet', 'surface-entete', 4.84],
  ['gantt-sous-projet', 'fond-sans-ressource', 4.34],
  ['gantt-close-trait', 'surface', 5.63],
  ['gantt-close-trait', 'surface-entete', 4.84],
  ['gantt-close-trait', 'fond-sans-ressource', 4.34],
  ['gantt-lien', 'surface', 6.86],
  ['gantt-jalon', 'fond-sans-ressource', 10.86],
  ['accent', 'gantt-absence', 3.85],
  ['flag', 'surface-entete', 5.56],
];

const arrondi = (r: number): number => Math.round(r * 100) / 100;

function verifier(paires: Paire[], seuil: number): void {
  const p = paletteSombre();
  for (const [a, b, attendu] of paires) {
    expect(p[a], `rôle ${a} dans la palette sombre`).toBeDefined();
    expect(p[b], `rôle ${b} dans la palette sombre`).toBeDefined();
    const r = rapportContraste(p[a]!, p[b]!);
    expect(arrondi(r), `${a} sur ${b}`).toBe(attendu);
    expect(r, `${a} sur ${b} : seuil ${seuil}`).toBeGreaterThanOrEqual(seuil);
  }
}

describe('palette sombre, contrastes (D-377 (3))', () => {
  it('CTR-8 : texte et accent, 4,5:1, rapports de D-377', () => verifier(TEXTE, 4.5));
  it('CTR-9 : barres et bordures d’état, 3:1, rapports de D-377', () => verifier(BARRES, 3));
  it('CTR-10 : texte principal sur chaque fond d’état de la palette sombre, 4,5:1', () => {
    const p = paletteSombre();
    for (const fond of [
      'success-bg',
      'warning-bg',
      'danger-bg',
      'info-bg',
      'flag-bg',
      'avenir-bg',
      'accent-bg',
    ]) {
      expect(p[fond], fond).toBeDefined();
      expect(rapportContraste(p.texte!, p[fond]!), `texte sur ${fond}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
