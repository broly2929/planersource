// Révision -r7 (D-271, D-416) : titres « EXC-n : … » des `it` préfixés par « cas » (IDU-1 les comptait comme identifiants
// de test en double) ; assertions inchangées.
// Lot exercice-fiscal (D-416 ; SPEC §8 « Paramètres (param, D-374) » point 11, §12.7 points 43 à 48) : EXF-1 à EXF-7.
// Valeurs recopiées des cas EXC-1 à EXC-5 (§12.7 point 49). Contrat :
//   `plan-de-charge/exercice.ts` exporte
//     exerciceContenant(mois 'AAAA-MM', d 1..12) → année A de l'exercice ;
//     premierMoisExercice(A, d), dernierMoisExercice(A, d) → 'AAAA-MM' ; libelleExercice(A, d) → « Exercice … » ;
//     libelleFin(d) → « Fin : <mois> » ; exerciceValide(A) → booléen (2000 à 2099) ;
//     listeExercices(moisCourant, d, affiche?) → [{ annee, debut, libelle }] ; sauterExercice(A, sens) → A ± 1 ou null.
//   `plan-de-charge/adresse.ts` : `parametresPilotage(search, moisCourant, peutCout, d)` ajoute `periode: 'exercice'`
//     (clé absente sans exercice) ; `adressePilotage` écrit `periode=exercice` ; `optionsPeriode(onglet)`.
//   `plan-de-charge/modeles-vue.ts` : `periode?: 'exercice'` dans `ContenuVue`, `ModeleVue` et le corps d'écriture.
import { describe, expect, it } from 'vitest';
import {
  adresseExportTableau,
  adressePilotage,
  optionsPeriode,
  parametresPilotage,
} from '../src/plan-de-charge/adresse.js';
import {
  dernierMoisExercice,
  exerciceContenant,
  exerciceValide,
  libelleExercice,
  libelleFin,
  listeExercices,
  premierMoisExercice,
  sauterExercice,
} from '../src/plan-de-charge/exercice.js';
import {
  appliquerModele,
  contenuCourant,
  estModifiee,
  type ContenuVue,
  type ModeleVue,
} from '../src/plan-de-charge/modeles-vue.js';

const q = (s: string) => new URLSearchParams(s);
const SUITE = '&affichage=charge&regroupement=ressource';

describe('EXF-1 : exercice qui contient un mois (EXC-1 à EXC-3)', () => {
  it('avril', () => {
    expect(exerciceContenant('2026-12', 4)).toBe(2026);
    expect(exerciceContenant('2027-03', 4)).toBe(2026);
    expect(exerciceContenant('2027-04', 4)).toBe(2027);
    expect(exerciceContenant('2026-03', 4)).toBe(2025);
  });
  it('janvier', () => {
    expect(exerciceContenant('2026-12', 1)).toBe(2026);
  });
  it('décembre', () => {
    expect(exerciceContenant('2026-12', 12)).toBe(2026);
    expect(exerciceContenant('2026-11', 12)).toBe(2025);
  });
});

describe('EXF-2 : premier mois, dernier mois, libellé, fin', () => {
  it('avril (EXC-1)', () => {
    expect(premierMoisExercice(2026, 4)).toBe('2026-04');
    expect(dernierMoisExercice(2026, 4)).toBe('2027-03');
    expect(libelleExercice(2026, 4)).toBe('Exercice 2026-2027');
    expect(libelleFin(4)).toBe('Fin : mars');
    expect(premierMoisExercice(2027, 4)).toBe('2027-04');
    expect(dernierMoisExercice(2027, 4)).toBe('2028-03');
    expect(libelleExercice(2027, 4)).toBe('Exercice 2027-2028');
  });
  it('janvier (EXC-2)', () => {
    expect(premierMoisExercice(2026, 1)).toBe('2026-01');
    expect(dernierMoisExercice(2026, 1)).toBe('2026-12');
    expect(libelleExercice(2026, 1)).toBe('Exercice 2026');
    expect(libelleFin(1)).toBe('Fin : décembre');
  });
  it('décembre (EXC-3)', () => {
    expect(premierMoisExercice(2026, 12)).toBe('2026-12');
    expect(dernierMoisExercice(2026, 12)).toBe('2027-11');
    expect(libelleExercice(2026, 12)).toBe('Exercice 2026-2027');
    expect(libelleFin(12)).toBe('Fin : novembre');
    expect(premierMoisExercice(2025, 12)).toBe('2025-12');
    expect(dernierMoisExercice(2025, 12)).toBe('2026-11');
    expect(libelleExercice(2025, 12)).toBe('Exercice 2025-2026');
  });
});

describe('EXF-3 : liste des exercices', () => {
  const libelles = (l: { libelle: string }[]) => l.map((e) => e.libelle);
  it('cas EXC-1 : avril, mois courant 2026-12 : 8 exercices', () => {
    const l = listeExercices('2026-12', 4);
    expect(libelles(l)).toEqual([
      'Exercice 2021-2022',
      'Exercice 2022-2023',
      'Exercice 2023-2024',
      'Exercice 2024-2025',
      'Exercice 2025-2026',
      'Exercice 2026-2027',
      'Exercice 2027-2028',
      'Exercice 2028-2029',
    ]);
    expect(l[5]).toEqual({ annee: 2026, debut: '2026-04', libelle: 'Exercice 2026-2027' });
  });
  it('cas EXC-2 : janvier, de « Exercice 2021 » à « Exercice 2028 »', () => {
    const l = libelles(listeExercices('2026-12', 1));
    expect(l[0]).toBe('Exercice 2021');
    expect(l.at(-1)).toBe('Exercice 2028');
    expect(l).toHaveLength(8);
  });
  it('cas EXC-4 : bornes 2000 et 2099', () => {
    expect(libelles(listeExercices('2001-06', 4))).toEqual([
      'Exercice 2000-2001',
      'Exercice 2001-2002',
      'Exercice 2002-2003',
      'Exercice 2003-2004',
    ]);
    const fin = libelles(listeExercices('2099-06', 4));
    expect(fin).toHaveLength(6);
    expect(fin[0]).toBe('Exercice 2094-2095');
    expect(fin.at(-1)).toBe('Exercice 2099-2100');
  });
  it('exercice affiché hors de la liste : ajouté à sa place', () => {
    const avant = libelles(listeExercices('2026-12', 4, 2015));
    expect(avant[0]).toBe('Exercice 2015-2016');
    expect(avant[1]).toBe('Exercice 2021-2022');
    expect(avant).toHaveLength(9);
    const apres = libelles(listeExercices('2026-12', 4, 2035));
    expect(apres.at(-1)).toBe('Exercice 2035-2036');
    expect(apres).toHaveLength(9);
    expect(libelles(listeExercices('2026-12', 4, 2026))).toHaveLength(8);
  });
});

describe('EXF-4 : saut d’un exercice et bornes', () => {
  it('cas EXC-1 : depuis 2026, suivant 2027, précédent 2025', () => {
    expect(sauterExercice(2026, 1)).toBe(2027);
    expect(sauterExercice(2026, -1)).toBe(2025);
  });
  it('cas EXC-4 : précédent depuis 2000 et suivant depuis 2099 impossibles ; 1999 hors bornes', () => {
    expect(sauterExercice(2000, -1)).toBeNull();
    expect(sauterExercice(2099, 1)).toBeNull();
    expect(exerciceValide(1999)).toBe(false);
    expect(exerciceValide(2000)).toBe(true);
    expect(exerciceValide(2099)).toBe(true);
    expect(exerciceValide(2100)).toBe(false);
    expect(exerciceContenant('2000-02', 4)).toBe(1999);
  });
});

describe('EXF-5 : adresse lue (EXC-5, début en avril)', () => {
  const lire = (s: string, onglet = 'charge') =>
    parametresPilotage(q(`onglet=${onglet}&${s}${SUITE}`), '2026-12', true, 4);
  it('debut non aligné : ramené au premier mois, corrigée', () => {
    const p = lire('debut=2026-07&periode=exercice');
    expect(p).toMatchObject({ debut: '2026-04', periode: 'exercice', corrige: true });
    expect(p.fin).toBeUndefined();
  });
  it('fin présent : retiré, corrigée', () => {
    const p = lire('debut=2026-04&fin=2027-12&periode=exercice');
    expect(p).toMatchObject({ debut: '2026-04', periode: 'exercice', corrige: true });
    expect(p.fin).toBeUndefined();
  });
  it('adresse canonique : inchangée', () => {
    expect(lire('debut=2026-04&periode=exercice')).toMatchObject({
      debut: '2026-04',
      periode: 'exercice',
      corrige: false,
    });
  });
  it('autre valeur : periode retirée, debut gardé, corrigée', () => {
    const p = lire('debut=2026-07&periode=autre');
    expect(p).toMatchObject({ debut: '2026-07', corrige: true });
    expect('periode' in p).toBe(false);
  });
  it('exercice hors bornes : periode retirée, debut gardé, corrigée', () => {
    const p = lire('debut=2000-02&periode=exercice');
    expect(p).toMatchObject({ debut: '2000-02', corrige: true });
    expect('periode' in p).toBe(false);
  });
  it('sans periode : résultat identique à celui d’aujourd’hui (début d’exercice sans effet)', () => {
    for (const s of ['debut=2026-07', 'debut=2026-07&fin=2028-06', 'debut=2026-04']) {
      const avec = parametresPilotage(q(`onglet=charge&${s}${SUITE}`), '2026-12', true, 4);
      const sans = parametresPilotage(q(`onglet=charge&${s}${SUITE}`), '2026-12', true);
      expect(avec, s).toEqual(sans);
      expect('periode' in avec, s).toBe(false);
    }
  });
  it('periode gardé sur les onglets « Arrêtés » et « Écarts »', () => {
    expect(lire('debut=2026-04&periode=exercice', 'arretes')).toMatchObject({
      onglet: 'arretes',
      periode: 'exercice',
      corrige: false,
    });
    expect(lire('debut=2026-04&periode=exercice', 'ecarts')).toMatchObject({
      onglet: 'ecarts',
      periode: 'exercice',
      corrige: false,
    });
  });
});

describe('EXF-6 : adresses écrites et options de « Période »', () => {
  const base = {
    onglet: 'charge' as const,
    debut: '2026-04',
    equipe: 'toutes' as const,
    affichage: 'charge' as const,
    regroupement: 'ressource' as const,
  };
  it('adressePilotage : periode=exercice sans fin ; sans période : adresse d’aujourd’hui', () => {
    expect(adressePilotage({ ...base, periode: 'exercice' })).toBe(
      '/pilotage?onglet=charge&debut=2026-04&periode=exercice&affichage=charge&regroupement=ressource',
    );
    expect(adressePilotage(base)).toBe(
      '/pilotage?onglet=charge&debut=2026-04&affichage=charge&regroupement=ressource',
    );
  });
  it('relue, l’adresse écrite est canonique', () => {
    const u = new URL(adressePilotage({ ...base, periode: 'exercice' }), 'http://x').searchParams;
    expect(parametresPilotage(u, '2026-12', true, 4).corrige).toBe(false);
  });
  it('export d’un exercice : debut=2026-04, ni fin ni periode', () => {
    const href = adresseExportTableau({ ...base, colonnes: [] });
    expect(href).toBe('/api/pilotage/export?debut=2026-04&affichage=charge&regroupement=ressource');
  });
  it('options de « Période » par onglet', () => {
    expect(optionsPeriode('charge').map((o) => o.label)).toEqual([
      '12 mois',
      '24 mois',
      '36 mois',
      'Exercice',
      'Personnalisée',
    ]);
    expect(optionsPeriode('arretes').map((o) => o.label)).toEqual(['12 mois', 'Exercice']);
  });
});

describe('EXF-7 : vues et période', () => {
  const modele = (suite: Partial<ModeleVue> = {}): ModeleVue => ({
    id: 7,
    nom: 'Ma vue',
    affichage: 'charge',
    regroupement: 'ressource',
    colonnes: [],
    equipe: null,
    cree_le: '2026-12-15T08:00:00.000Z',
    modifie_le: '2026-12-15T08:00:00.000Z',
    ...suite,
  });
  const ctx = { peutCout: true, equipes: [] };
  it('appliquerModele : periode exercice gardée ; sans période : pas de clé', () => {
    expect(appliquerModele(modele({ periode: 'exercice' }), ctx)).toEqual({
      affichage: 'charge',
      regroupement: 'ressource',
      equipe: 'toutes',
      colonnes: [],
      periode: 'exercice',
    });
    for (const m of [modele({ periode: null }), modele()]) {
      expect('periode' in appliquerModele(m, ctx)).toBe(false);
    }
  });
  it('contenuCourant : periode exercice seulement en « Exercice »', () => {
    const c: ContenuVue = {
      affichage: 'charge',
      regroupement: 'ressource',
      equipe: 'toutes',
      colonnes: [],
    };
    expect(contenuCourant({ ...c, periode: 'exercice' })).toEqual({
      affichage: 'charge',
      regroupement: 'ressource',
      colonnes: [],
      periode: 'exercice',
    });
    expect('periode' in contenuCourant(c)).toBe(false);
  });
  it('estModifiee ignore la période (point 37)', () => {
    const c: ContenuVue = {
      affichage: 'charge',
      regroupement: 'ressource',
      equipe: 'toutes',
      colonnes: [],
    };
    expect(estModifiee({ ...c, periode: 'exercice' }, c)).toBe(false);
    expect(estModifiee(c, { ...c, periode: 'exercice' })).toBe(false);
  });
});
