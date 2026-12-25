// Lot corrections-1 (D-283) : COR-7 à COR-9. Valeurs recopiées de SPEC §4, « Absences et charge depuis le taux »,
// point 26 (marque « modifié par D-283 ») et de D-283 (6).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { libelleCase, libelleCaseNonModifiable } from '../src/absences/grille.js';
import { BORNES_LECTURE, type Absence } from '../src/absences/logique.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../src');

const absence = (champs: Partial<Absence>): Absence => ({
  id: 1,
  ressource_id: 7,
  debut: '2027-01-05',
  fin: '2027-01-05',
  portion: 'matin',
  motif: 'conge',
  ...champs,
});

describe('corrections-1, nom accessible des cases non modifiables (point 26)', () => {
  it('COR-7 : même contenu que la case modifiable, plus « non modifiable »', () => {
    expect(libelleCaseNonModifiable('Alice', absence({}), '2027-01-05')).toBe(
      'Alice, 2027/01/05, Congé, matin, non modifiable',
    );
    const cas: [Absence['motif'], Absence['portion'], string][] = [
      ['conge', 'journee', 'Congé, journée'],
      ['formation', 'matin', 'Formation, matin'],
      ['autre', 'apres_midi', 'Autre, après-midi'],
    ];
    for (const [motif, portion, texte] of cas) {
      const a = absence({ motif, portion });
      expect(libelleCaseNonModifiable('Bob', a, '2027-01-05')).toBe(
        `Bob, 2027/01/05, ${texte}, non modifiable`,
      );
      expect(libelleCaseNonModifiable('Bob', a, '2027-01-05')).toBe(
        `${libelleCase('Bob', a, '2027-01-05')}, non modifiable`,
      );
    }
  });
});

describe('corrections-1, contraste des couleurs de la grille (point 26)', () => {
  const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string): number => {
    const [haut, bas] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (haut! + 0.05) / (bas! + 0.05);
  };

  it('COR-8-r2 : chaque couple jeton de fond et texte blanc (texte-inverse, valeur claire) employé par la grille atteint 4,5', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    const grille = readFileSync(join(SRC, 'screens/GrilleAbsences.tsx'), 'utf8');
    const jetons = [...grille.matchAll(/bg-([a-z-]+) text-texte-inverse/g)].map((m) => m[1]!);
    expect([...new Set(jetons)].sort()).toEqual(['accent', 'success', 'texte-aide', 'warning']);
    for (const jeton of new Set(jetons)) {
      const valeur = new RegExp(`--color-${jeton}:\\s*(#[0-9a-fA-F]{6});`).exec(css)?.[1];
      expect(valeur, `jeton ${jeton}`).toBeDefined();
      expect(ratio(valeur!, '#ffffff'), `jeton ${jeton} ${valeur}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('corrections-1, bornes de lecture des absences d’une ressource (D-283 (6))', () => {
  it('COR-9 : BORNES_LECTURE', () => {
    expect(BORNES_LECTURE).toBe('du=2000-01-01&au=2099-12-31');
  });
});
