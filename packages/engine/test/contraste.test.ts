import { describe, expect, it } from 'vitest';
import {
  estCouleursParDefaut,
  fondAccent,
  rapportContraste,
  texteSur,
  THEMES,
  verifierCouleurs,
  violationsCouleurs,
  type Couleurs,
} from '../src/index.js';

/*
 * Lot param-2 (D-378) : fonction pure de contraste (SPEC §8 « Paramètres (param, D-374) » point 6). Valeurs
 * attendues recopiées de D-374 (4) (rapports WCAG 2.x des trois thèmes, arrondis à deux décimales). Cas d'échec
 * hors thèmes : références WCAG publiées (#767676 sur blanc 4,54:1 ; #777777 sur blanc 4,48:1) et valeurs relevées
 * une fois par un calcul indépendant de la fonction testée.
 */
const BLANC = '#FFFFFF';
const NOIR_TEXTE = '#111827';

const PLANERSOURCE: Couleurs = {
  barre_laterale: '#FFFFFF',
  barre_active: '#E5E7EB',
  bandeau_titre: '#FFFFFF',
  accent: '#1D4ED8',
  barres_gantt: '#1D4ED8',
  lignes_groupe: '#FFFFFF',
};
const BLEU_NUIT: Couleurs = {
  barre_laterale: '#1E293B',
  barre_active: '#334155',
  bandeau_titre: '#1E293B',
  accent: '#1D4ED8',
  barres_gantt: '#1E40AF',
  lignes_groupe: '#EFF6FF',
};
const VERT: Couleurs = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};

describe('Contraste (CTR-1 à CTR-5)', () => {
  it('CTR-1 : rapport de contraste WCAG 2.x, paires de D-374 (4), symétrique', () => {
    const paires: [string, string, number][] = [
      [NOIR_TEXTE, '#FFFFFF', 17.74], // PlanerSource : texte sur a et c
      [NOIR_TEXTE, '#E5E7EB', 14.33], // PlanerSource : texte sur b
      [BLANC, '#1D4ED8', 6.7], // texte sur d ; d sur blanc
      [BLANC, '#1E293B', 14.63], // Bleu nuit : texte sur a et c
      [BLANC, '#334155', 10.35], // texte sur b
      ['#1D4ED8', '#EFF6FF', 6.16], // d sur f
      [BLANC, '#1E40AF', 8.72], // e sur blanc
      ['#1E40AF', '#EFF6FF', 8.01], // e sur f
      [BLANC, '#14532D', 9.11], // Vert : texte sur a et c
      [BLANC, '#166534', 7.13], // texte sur b ; e sur blanc
      [BLANC, '#15803D', 5.02], // texte sur d ; d sur blanc
      ['#15803D', '#F0FDF4', 4.79], // d sur f
      ['#166534', '#F0FDF4', 6.81], // e sur f
    ];
    for (const [a, b, attendu] of paires) {
      expect(Math.round(rapportContraste(a, b) * 100) / 100, `${a} / ${b}`).toBe(attendu);
      expect(rapportContraste(b, a)).toBeCloseTo(rapportContraste(a, b), 10);
    }
    expect(rapportContraste('#767676', BLANC)).toBeGreaterThanOrEqual(4.5);
    expect(rapportContraste('#777777', BLANC)).toBeLessThan(4.5);
    expect(rapportContraste(BLANC, BLANC)).toBe(1);
    expect(rapportContraste('#ffffff', '#000000')).toBe(21);
  });

  it('CTR-2 : texte calculé blanc ou quasi noir selon le contraste le plus haut, sur a, b, c et d des thèmes', () => {
    // PlanerSource : quasi noir sur a, b, c ; blanc sur d (D-374 (4)).
    expect(texteSur('#FFFFFF')).toBe(NOIR_TEXTE);
    expect(texteSur('#E5E7EB')).toBe(NOIR_TEXTE);
    expect(texteSur('#1D4ED8')).toBe(BLANC);
    // Bleu nuit et Vert : blanc partout.
    for (const fond of ['#1E293B', '#334155', '#14532D', '#166534', '#15803D']) {
      expect(texteSur(fond), fond).toBe(BLANC);
    }
    // Casse libre.
    expect(texteSur('#1e293b')).toBe(BLANC);
  });

  it('CTR-3 : les trois thèmes passent les trois règles', () => {
    for (const t of [PLANERSOURCE, BLEU_NUIT, VERT]) {
      expect(verifierCouleurs(t)).toBeNull();
      expect(violationsCouleurs(t)).toEqual([]);
    }
  });

  it('CTR-4-r1 : règles, zones, seuil inclusif et ordre', () => {
    // Texte : a à 4,23:1 au mieux (blanc) : contraste_texte sur la zone a.
    const a = verifierCouleurs({ ...PLANERSOURCE, barre_laterale: '#7B7B7B' });
    expect(a).toMatchObject({ code: 'contraste_texte', zone: 'barre_laterale', seuil: 4.5 });
    expect(Math.round(a!.rapport * 100) / 100).toBe(4.23);
    // Zone en faute : b, c, d.
    expect(verifierCouleurs({ ...PLANERSOURCE, barre_active: '#7B7B7B' })).toMatchObject({
      code: 'contraste_texte',
      zone: 'barre_active',
    });
    expect(verifierCouleurs({ ...PLANERSOURCE, bandeau_titre: '#7B7B7B' })).toMatchObject({
      code: 'contraste_texte',
      zone: 'bandeau_titre',
    });
    expect(verifierCouleurs({ ...PLANERSOURCE, accent: '#7B7B7B' })).toMatchObject({
      code: 'contraste_texte',
      zone: 'accent',
    });
    // Accent : d clair (texte noir lisible dessus) mais 2,54:1 sur le blanc.
    expect(verifierCouleurs({ ...PLANERSOURCE, accent: '#9CA3AF' })).toMatchObject({
      code: 'contraste_accent',
      zone: 'accent',
      seuil: 4.5,
    });
    // Accent sur f : d bleu (6,70 sur blanc) sur un f foncé (2,18).
    expect(verifierCouleurs({ ...PLANERSOURCE, lignes_groupe: '#1E293B' })).toMatchObject({
      code: 'contraste_accent',
      zone: 'accent',
    });
    // Barres : e à 1,47:1 sur le blanc.
    expect(verifierCouleurs({ ...PLANERSOURCE, barres_gantt: '#D1D5DB' })).toMatchObject({
      code: 'contraste_barres',
      zone: 'barres_gantt',
      seuil: 3,
    });
    // Barres sur f seulement : e 7,56 sur blanc, 1,91 sur f gris moyen ; d noir passe sur blanc (21) et sur f (5,32).
    expect(
      verifierCouleurs({
        ...PLANERSOURCE,
        accent: '#000000',
        barres_gantt: '#4B5563',
        lignes_groupe: '#808080',
      }),
    ).toMatchObject({ code: 'contraste_barres', zone: 'barres_gantt' });
    // Seuil inclusif : #767676 (4,54) passe en accent sur le blanc mais échoue sur le fond de survol (4,24, D-380) ;
    // #777777 (4,48) échoue d'abord au texte (blanc 4,48).
    expect(rapportContraste('#767676', BLANC)).toBeGreaterThanOrEqual(4.5);
    expect(verifierCouleurs({ ...PLANERSOURCE, accent: '#767676' })).toMatchObject({
      code: 'contraste_accent',
      zone: 'accent',
      sur: 'fond_accent',
    });
    expect(verifierCouleurs({ ...PLANERSOURCE, accent: '#777777' })).toMatchObject({
      code: 'contraste_texte',
      zone: 'accent',
    });
    // Ordre : texte, puis accent, puis barres, toutes violées ensemble.
    const toutes: Couleurs = {
      ...PLANERSOURCE,
      barre_laterale: '#7B7B7B',
      accent: '#9CA3AF',
      barres_gantt: '#D1D5DB',
    };
    expect(violationsCouleurs(toutes).map((v) => v.code)).toEqual([
      'contraste_texte',
      'contraste_accent',
      'contraste_barres',
    ]);
    expect(verifierCouleurs(toutes)).toMatchObject({
      code: 'contraste_texte',
      zone: 'barre_laterale',
    });
    expect(verifierCouleurs({ ...toutes, barre_laterale: '#FFFFFF' })).toMatchObject({
      code: 'contraste_accent',
    });
    expect(
      verifierCouleurs({ ...toutes, barre_laterale: '#FFFFFF', accent: '#1D4ED8' }),
    ).toMatchObject({ code: 'contraste_barres' });
  });

  it('CTR-5 : thèmes prêts (valeurs de D-374 (4)) ; « PlanerSource » reconnu comme défaut, casse libre', () => {
    expect(THEMES.map((t) => t.nom)).toEqual(['PlanerSource', 'Bleu nuit', 'Vert']);
    expect(THEMES[0]!.couleurs).toEqual(PLANERSOURCE);
    expect(THEMES[1]!.couleurs).toEqual(BLEU_NUIT);
    expect(THEMES[2]!.couleurs).toEqual(VERT);
    expect(estCouleursParDefaut(PLANERSOURCE)).toBe(true);
    const minuscules = Object.fromEntries(
      Object.entries(PLANERSOURCE).map(([k, v]) => [k, v.toLowerCase()]),
    ) as Couleurs;
    expect(estCouleursParDefaut(minuscules)).toBe(true);
    expect(estCouleursParDefaut(BLEU_NUIT)).toBe(false);
    expect(estCouleursParDefaut({ ...PLANERSOURCE, barres_gantt: '#1D4ED9' })).toBe(false);
  });

  it('CTR-6 : le seuil se compare à la valeur complète : 4,499 est refusé, même si l’arrondi à une décimale vaut 4,5', () => {
    // #6F7975 : rapport 4,4989… avec le blanc (meilleur texte) ; à une décimale, 4,5.
    const r = rapportContraste('#6F7975', BLANC);
    expect(r).toBeLessThan(4.5);
    expect(r).toBeGreaterThan(4.498);
    expect(Math.round(r * 10) / 10).toBe(4.5);
    const echec = verifierCouleurs({ ...PLANERSOURCE, barre_laterale: '#6F7975' });
    expect(echec).toMatchObject({ code: 'contraste_texte', zone: 'barre_laterale' });
    expect(echec!.rapport).toBeLessThan(4.5);
  });

  it('CTR-7 : fond de survol dérivé de d (6 % sur blanc) : thèmes, contraste de d et du texte principal', () => {
    expect(fondAccent('#1D4ED8')).toBe('#F1F4FD');
    expect(fondAccent('#15803D')).toBe('#F1F7F3');
    expect(fondAccent('#767676')).toBe('#F7F7F7');
    expect(fondAccent('#15803d')).toBe('#F1F7F3'); // casse libre
    // d sur ce fond : « PlanerSource » et « Bleu nuit » 6,09, « Vert » 4,62 (au moins 4,5).
    const arrondi = (d: string) => Math.round(rapportContraste(d, fondAccent(d)) * 100) / 100;
    expect(arrondi('#1D4ED8')).toBe(6.09);
    expect(arrondi('#15803D')).toBe(4.62);
    expect(arrondi('#767676')).toBe(4.24);
    // Texte principal sur ce fond : toute couleur de d (grille de 216) garde au moins 4,5:1.
    const pas = [0, 51, 102, 153, 204, 255];
    for (const r of pas) {
      for (const g of pas) {
        for (const b of pas) {
          const d = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
          expect(rapportContraste(NOIR_TEXTE, fondAccent(d)), d).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
