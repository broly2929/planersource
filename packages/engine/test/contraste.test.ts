import { describe, expect, it } from 'vitest';
import {
  estCouleursParDefaut,
  fondAccent,
  fondsCentre,
  fondsSelection,
  normaliserCouleurs,
  PAIRES_CENTRE,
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

  it('CTR-5-r1 : thèmes prêts (valeurs de D-374 (4)) avec la teinte du centre de D-387 (« PlanerSource » sans) ; « PlanerSource » reconnu comme défaut, casse libre', () => {
    expect(THEMES.map((t) => t.nom)).toEqual(['PlanerSource', 'Bleu nuit', 'Vert']);
    expect(THEMES[0]!.couleurs).toEqual(PLANERSOURCE);
    expect(THEMES[1]!.couleurs).toEqual({ ...BLEU_NUIT, teinte_centre: '#DBEAFE' });
    expect(THEMES[2]!.couleurs).toEqual({ ...VERT, teinte_centre: '#D5F5E0' });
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

/*
 * Lot param-4 (D-388) : teinte du centre (SPEC §8 point 6, D-386, D-387, D-388). Valeurs recopiées de D-387 (3) et
 * D-388 (1) : fonds dérivés, rapports minimaux (deux décimales, tronqués), limite #DADADA.
 */
const SANS_TEINTE_GRIS = (g: string): Couleurs => ({ ...PLANERSOURCE, teinte_centre: g });
const tronque = (r: number): number => Math.floor(r * 100) / 100;

describe('Teinte du centre (CTR-11 à CTR-16)', () => {
  it('CTR-11 : fondsCentre, 20 %, 50 %, 50 %, 100 % sur blanc, canal arrondi, majuscules', () => {
    expect(fondsCentre('#DBEAFE')).toEqual({
      surface: '#F8FBFF',
      fond: '#EDF5FF',
      'surface-alt': '#EDF5FF',
      'surface-entete': '#DBEAFE',
    });
    expect(fondsCentre('#D5F5E0')).toEqual({
      surface: '#F7FDF9',
      fond: '#EAFAF0',
      'surface-alt': '#EAFAF0',
      'surface-entete': '#D5F5E0',
    });
    expect(fondsCentre('#dadada')).toEqual({
      surface: '#F8F8F8',
      fond: '#EDEDED',
      'surface-alt': '#EDEDED',
      'surface-entete': '#DADADA',
    });
  });

  it('CTR-12-r1 : les trois thèmes passent les quatre règles ; rapports minimaux par thème (D-388 (1))', () => {
    for (const t of THEMES) expect(violationsCouleurs(t.couleurs), t.nom).toEqual([]);
    // Minimum 4,5:1 et minimum 3:1, par thème, sur les paires de D-387 (1).
    const minimums = (c: Couleurs) => {
      const f = fondsCentre(c.teinte_centre!);
      let m45 = 99;
      let m3 = 99;
      for (const p of PAIRES_CENTRE) {
        const couleur =
          p.couleur === 'accent'
            ? c.accent
            : p.couleur === 'barres_gantt'
              ? c.barres_gantt
              : p.couleur;
        const r = rapportContraste(couleur, f[p.fond]);
        if (p.seuil === 4.5) m45 = Math.min(m45, r);
        else m3 = Math.min(m3, r);
      }
      return [tronque(m45), tronque(m3)];
    };
    expect(minimums(THEMES[1]!.couleurs)).toEqual([4.74, 3.96]);
    expect(minimums(THEMES[2]!.couleurs)).toEqual([4.64, 4.13]);
  });

  it('CTR-13 : limite : gris #DADADA accepté (4,50:1), #D9D9D9 refusé ; `flag` #AC1036 au moins 4,5:1 sur ses fonds', () => {
    expect(violationsCouleurs(SANS_TEINTE_GRIS('#DADADA'))).toEqual([]);
    expect(rapportContraste('#5B606C', '#DADADA')).toBeGreaterThanOrEqual(4.5);
    expect(tronque(rapportContraste('#5B606C', '#DADADA'))).toBe(4.5);
    const refus = verifierCouleurs(SANS_TEINTE_GRIS('#D9D9D9'));
    expect(refus).toMatchObject({
      code: 'contraste_centre',
      zone: 'teinte_centre',
      sur: 'surface-entete',
    });
    expect(refus!.rapport).toBeLessThan(4.5);
    for (const fond of ['#FFE4E6', '#FFFFFF', '#F9FAFB', '#F3F4F6']) {
      expect(rapportContraste('#AC1036', fond), fond).toBeGreaterThanOrEqual(4.5);
    }
    expect(tronque(rapportContraste('#AC1036', '#FFE4E6'))).toBe(6.07);
  });

  it('CTR-14 : refus `contraste_centre` : code, zone, `sur` ; ordre des fonds ; règle en dernière place', () => {
    // #808080 : le fond de page est déjà trop foncé pour `texte-aide` (première paire en faute, ordre du relevé).
    expect(verifierCouleurs(SANS_TEINTE_GRIS('#808080'))).toMatchObject({
      code: 'contraste_centre',
      zone: 'teinte_centre',
      sur: 'fond',
      role: 'texte-aide',
    });
    // #D9D9D9 : seul le fond le plus soutenu manque (`texte-discret` sur les en-têtes).
    expect(verifierCouleurs(SANS_TEINTE_GRIS('#D9D9D9'))).toMatchObject({
      sur: 'surface-entete',
      role: 'texte-discret',
    });
    // Règle en dernière place : un accent trop clair garde son code, teinte ou non.
    const accentClair = { ...PLANERSOURCE, accent: '#9CA3AF', teinte_centre: '#D9D9D9' };
    expect(verifierCouleurs(accentClair)).toMatchObject({ code: 'contraste_accent' });
    expect(violationsCouleurs(accentClair).map((e) => e.code)).toEqual([
      'contraste_accent',
      'contraste_centre',
    ]);
    // Sans teinte : aucune règle du centre.
    expect(violationsCouleurs(PLANERSOURCE)).toEqual([]);
  });

  it('CTR-15 : liste des paires réelles de D-387 (1)', () => {
    const roles = (fond: string, seuil: number) =>
      PAIRES_CENTRE.filter((p) => p.fond === fond && p.seuil === seuil).map((p) => p.role);
    const texte = ['texte', 'texte-fort', 'texte-second', 'texte-aide'];
    const traits = [
      'barres_gantt',
      'trait-accent',
      'trait-warning',
      'gantt-sous-projet',
      'gantt-jalon',
      'gantt-lien',
      'gantt-close-trait',
    ];
    expect(roles('fond', 4.5)).toEqual([...texte, 'accent', 'danger', 'flag']);
    expect(roles('fond', 3)).toEqual([]);
    expect(roles('surface', 4.5)).toEqual([
      ...texte,
      'texte-discret',
      'accent',
      'danger',
      'flag',
      'warning',
    ]);
    expect(roles('surface', 3)).toEqual(traits);
    expect(roles('surface-alt', 4.5)).toEqual([
      ...texte,
      'texte-discret',
      'accent',
      'danger',
      'flag',
    ]);
    expect(roles('surface-alt', 3)).toEqual(traits);
    expect(roles('surface-entete', 4.5)).toEqual([...texte, 'texte-discret', 'flag']);
    expect(roles('surface-entete', 3)).toEqual(traits);
    const tous = PAIRES_CENTRE.map((p) => p.role);
    expect(tous).not.toContain('success');
    expect(tous).not.toContain('info');
    expect(tous).not.toContain('texte-desactive');
  });

  it('CTR-16 : rangement : la teinte est gardée en majuscules ; une teinte n’est jamais le défaut', () => {
    const n = normaliserCouleurs({ ...PLANERSOURCE, teinte_centre: '#dbeafe' });
    expect(n.teinte_centre).toBe('#DBEAFE');
    expect(Object.keys(normaliserCouleurs(PLANERSOURCE))).not.toContain('teinte_centre');
    expect(estCouleursParDefaut({ ...PLANERSOURCE, teinte_centre: '#DBEAFE' })).toBe(false);
    expect(estCouleursParDefaut(PLANERSOURCE)).toBe(true);
  });
});

/*
 * Lot selection-teinte (D-409) : fond de sélection et de survol sous une teinte du centre (BKL-D18). Valeurs attendues
 * recopiées de D-409 (2) ; seuils 1,22 (sélection) et 1,04 (survol), mesurés sur `surface`.
 */
describe('Sélection et survol sous une teinte (CTR-18 à CTR-22)', () => {
  const [PS, BLEU, VERT] = THEMES.map((t) => t.couleurs) as [Couleurs, Couleurs, Couleurs];
  const TEXTES_LIGNE = [
    '#111827',
    '#1F2937',
    '#374151',
    '#4B5563',
    '#5B606C',
    '#B91C1C',
    '#AC1036',
  ];
  const lisible = (c: Couleurs, fond: string) =>
    [...TEXTES_LIGNE, c.accent].every((t) => rapportContraste(t, fond) >= 4.5);

  it('CTR-18 : « Bleu nuit » : sélection 14 % #D9E3FA sans bordure, 1,22 atteint ; survol gardé', () => {
    const s = fondsSelection(BLEU)!;
    expect(s).toEqual({
      selection: '#D9E3FA',
      partSelection: 14,
      bordureSelection: false,
      survol: null,
      partSurvol: null,
    });
    const surface = fondsCentre(BLEU.teinte_centre!).surface;
    expect(rapportContraste(s.selection, surface)).toBeGreaterThanOrEqual(1.22);
    expect(rapportContraste(BLEU.accent, s.selection)).toBeGreaterThanOrEqual(4.5);
    expect(lisible(BLEU, s.selection)).toBe(true);
    expect(
      rapportContraste(fondsCentre(BLEU.teinte_centre!)['surface-alt'], surface),
    ).toBeGreaterThanOrEqual(1.04);
  });

  it('CTR-19 : « Vert » : repli 6 % #E9F6EE avec bordure de 2 px ; 7 % refusé ; survol gardé', () => {
    expect(fondsSelection(VERT)).toEqual({
      selection: '#E9F6EE',
      partSelection: 6,
      bordureSelection: true,
      survol: null,
      partSurvol: null,
    });
    expect(rapportContraste(VERT.accent, '#E9F6EE')).toBeGreaterThanOrEqual(4.5);
    expect(rapportContraste(fondsCentre(VERT.teinte_centre!).surface, '#E9F6EE')).toBeLessThan(
      1.22,
    );
  });

  it('CTR-20-r1 : sans teinte (null, absente, invalide, thèmes sans teinte) : null', () => {
    expect(fondsSelection(PS)).toBeNull();
    const bleuSans = Object.fromEntries(
      Object.entries(BLEU).filter(([k]) => k !== 'teinte_centre'),
    ) as Couleurs;
    expect(fondsSelection(bleuSans)).toBeNull();
    // Clé présente mais non définie (objet venu du JSON ou d'un formulaire), sans passer par le type.
    expect(fondsSelection({ ...VERT, teinte_centre: undefined } as unknown as Couleurs)).toBeNull();
    expect(fondsSelection({ ...VERT, teinte_centre: 'rouge' })).toBeNull();
    expect(fondsSelection({ ...VERT, teinte_centre: '' })).toBeNull();
  });

  it('CTR-21 : survol dérivé sous #FEFEFE ; #DADADA : sélection 14 % #D9E0F4, survol gardé', () => {
    expect(fondsSelection({ ...PS, teinte_centre: '#FEFEFE' })).toEqual({
      selection: '#E2E8FA',
      partSelection: 13,
      bordureSelection: false,
      survol: '#F8FAFE',
      partSurvol: 3,
    });
    expect(fondsSelection({ ...PS, teinte_centre: '#DADADA' })).toEqual({
      selection: '#D9E0F4',
      partSelection: 14,
      bordureSelection: false,
      survol: null,
      partSurvol: null,
    });
  });

  it('CTR-22 : toute combinaison acceptée : accent et textes des lignes ≥ 4,5 ; seuil atteint sans bordure ; p + 1 illisible avec bordure', () => {
    const pas = [0xd0, 0xe0, 0xf0, 0xfe];
    const cas: Couleurs[] = [BLEU, VERT];
    for (const t of THEMES) {
      for (const r of pas)
        for (const g of pas)
          for (const b of pas) {
            const hexa = `#${[r, g, b].map((v) => v.toString(16).toUpperCase()).join('')}`;
            cas.push({ ...t.couleurs, teinte_centre: hexa });
          }
    }
    let essayes = 0;
    for (const c of cas) {
      if (verifierCouleurs(c) !== null) continue;
      essayes++;
      const s = fondsSelection(c)!;
      const surface = fondsCentre(c.teinte_centre!).surface;
      const melange = (p: number) =>
        `#${[0, 1, 2]
          .map((i) =>
            Math.round(
              (p / 100) * parseInt(c.accent.slice(1 + 2 * i, 3 + 2 * i), 16) +
                (1 - p / 100) * parseInt(surface.slice(1 + 2 * i, 3 + 2 * i), 16),
            )
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')}`.toUpperCase();
      expect(s.selection, c.teinte_centre).toBe(melange(s.partSelection));
      expect(lisible(c, s.selection), c.teinte_centre).toBe(true);
      if (s.bordureSelection) {
        expect(lisible(c, melange(s.partSelection + 1)), c.teinte_centre).toBe(false);
      } else {
        expect(rapportContraste(s.selection, surface), c.teinte_centre).toBeGreaterThanOrEqual(
          1.22,
        );
      }
      const survol = s.survol ?? fondsCentre(c.teinte_centre!)['surface-alt'];
      expect(lisible(c, survol), c.teinte_centre).toBe(true);
      if (s.survol !== null) expect(s.survol).toBe(melange(s.partSurvol!));
    }
    expect(essayes).toBeGreaterThan(20);
  });
});
