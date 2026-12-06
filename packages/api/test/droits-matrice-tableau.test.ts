// Lot droits-matrice (D-395) : lignes à 0,00 € trompeuses du Pilotage (BKL-D20). PZR-1, PZR-2 (docs/tests.md,
// section « Lot droits-matrice (D-395) »). Règle : SPEC §12.7 point 6 (modifié par D-395) : en mode Coût, une
// ressource ou un projet sans aucune paire dans la portée financière de l'utilisateur n'a pas de ligne ; mode Charge
// inchangé ; totaux inchangés (somme des lignes visibles).
// Jeu : Alice (1) sur le projet A (1), activité 11 ; Bob (2) sur le projet B (2), activité 21. Le chef de A ne voit les
// coûts que de A : `GET /api/charge/couts` ne lui renvoie que les paires de A.
import { describe, expect, it } from 'vitest';
import { construireTableau, type EntreeTableau } from '../src/charge/tableau.js';

const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

const charge: EntreeTableau['charge'] = {
  mois: MOIS,
  date_lecture: '2027-01-15',
  ressources: [
    { ressource_id: 2, nom: 'Bob', actif: true, equipe_id: null },
    { ressource_id: 1, nom: 'Alice', actif: true, equipe_id: null },
  ],
  projets: [
    {
      projet_id: 1,
      code: 'A',
      nom: 'Projet A',
      parent_id: null,
      otp_effectif: null,
      chef: 'C',
      debut_planifie: null,
      fin_planifiee: null,
      clos: false,
    },
    {
      projet_id: 2,
      code: 'B',
      nom: 'Projet B',
      parent_id: null,
      otp_effectif: null,
      chef: 'H',
      debut_planifie: null,
      fin_planifiee: null,
      clos: false,
    },
  ],
  activites: [
    {
      element_id: 11,
      projet_id: 1,
      wbs: '1',
      nom: 'Étude',
      otp_effectif: null,
      debut_planifie: null,
      fin_planifiee: null,
    },
    {
      element_id: 21,
      projet_id: 2,
      wbs: '1',
      nom: 'Support',
      otp_effectif: null,
      debut_planifie: null,
      fin_planifiee: null,
    },
  ],
  disponibles: [1, 2].flatMap((r) =>
    MOIS.map((mois) => ({ ressource_id: r, mois, disponible: 20 })),
  ),
  lignes: [
    { ressource_id: 1, projet_id: 1, element_id: 11, mois: '2027-01', reel: 1, planifie: 1 },
    { ressource_id: 2, projet_id: 2, element_id: 21, mois: '2027-01', reel: 2, planifie: 0 },
  ],
  mesures: [
    {
      ressource_id: 1,
      projet_id: 1,
      element_id: 11,
      realise: 1,
      realise_non_valide: 0,
      reste: 1,
      terminaison: 2,
    },
    {
      ressource_id: 2,
      projet_id: 2,
      element_id: 21,
      realise: 2,
      realise_non_valide: 0,
      reste: 0,
      terminaison: 2,
    },
  ],
} as EntreeTableau['charge'];

const ligneCout = (r: number, p: number, e: number, cout: number) => ({
  ressource_id: r,
  projet_id: p,
  element_id: e,
  mois: '2027-01',
  realise: cout / 2,
  realise_non_valide: 0,
  reste: cout / 2,
  cout,
  taux_manquant: false,
});
const mesureCout = (r: number, p: number, e: number, cout: number) => ({
  ressource_id: r,
  projet_id: p,
  element_id: e,
  realise: cout / 2,
  realise_non_valide: 0,
  reste: cout / 2,
  terminaison: cout,
  taux_manquant: false,
});

/** Coûts du chef de A : paires de A seulement. */
const coutsChef = {
  mois: MOIS,
  date_lecture: '2027-01-15',
  lignes: [ligneCout(1, 1, 11, 1000)],
  mesures: [mesureCout(1, 1, 11, 1000)],
  taux_du_jour: [{ ressource_id: 1, montant: 500, source: 'propre' as const }],
} as unknown as NonNullable<EntreeTableau['couts']>;

/** Coûts de l'administrateur : toutes les paires. */
const coutsAdmin = {
  ...coutsChef,
  lignes: [ligneCout(1, 1, 11, 1000), ligneCout(2, 2, 21, 0)],
  mesures: [mesureCout(1, 1, 11, 1000), mesureCout(2, 2, 21, 0)],
  taux_du_jour: [
    { ressource_id: 1, montant: 500, source: 'propre' as const },
    { ressource_id: 2, montant: null, source: null },
  ],
} as unknown as NonNullable<EntreeTableau['couts']>;

const tableau = (
  affichage: 'charge' | 'cout',
  regroupement: 'ressource' | 'projet',
  couts: EntreeTableau['couts'],
) =>
  construireTableau({
    affichage,
    regroupement,
    charge,
    couts: affichage === 'cout' ? couts : null,
    equipes: [],
    finances: true,
  });

const cles = (t: ReturnType<typeof tableau>) => t.lignes.map((l) => l.cle);

/** Même charge, plus Carla (3) : aucune charge dans les mois affichés (PZR-4). */
const chargeAvecCarla = {
  ...charge,
  ressources: [
    ...charge.ressources,
    { ressource_id: 3, nom: 'Carla', actif: true, equipe_id: null },
  ],
} as EntreeTableau['charge'];

describe('Lot droits-matrice : lignes sans paire visible en mode Coût (D-395, BKL-D20)', () => {
  it('PZR-1 : « Par ressource », Coût : aucune ligne pour Bob (aucune paire visible) ; Charge : ligne Bob ; coûts de toutes les paires : ligne Bob', () => {
    const cout = tableau('cout', 'ressource', coutsChef);
    expect(cles(cout)).toEqual(['r:1', 'r:1/p:1', 'r:1/p:1/a:11']);
    expect(cout.lignes.find((l) => l.libelle === 'Bob')).toBeUndefined();

    const enCharge = tableau('charge', 'ressource', coutsChef);
    expect(cles(enCharge)).toEqual([
      'r:1',
      'd:1',
      'r:1/p:1',
      'r:1/p:1/a:11',
      'r:2',
      'd:2',
      'r:2/p:2',
      'r:2/p:2/a:21',
    ]);

    const admin = tableau('cout', 'ressource', coutsAdmin);
    expect(cles(admin)).toEqual([
      'r:1',
      'r:1/p:1',
      'r:1/p:1/a:11',
      'r:2',
      'r:2/p:2',
      'r:2/p:2/a:21',
    ]);
    expect(admin.lignes.find((l) => l.cle === 'r:2')!.mois[0]!.valeur).toBe(0);
  });

  it('PZR-2 : « Par projet », Coût : aucune ligne pour le projet B hors portée ; « Total » égal à la somme des lignes visibles', () => {
    const cout = tableau('cout', 'projet', coutsChef);
    expect(cles(cout)).toEqual(['p:1', 'p:1/a:11', 'p:1/a:11/r:1']);
    expect(cout.total!.mois[0]!.valeur).toBe(1000);
    expect(cout.total!.mesure!.total).toBe(1000);
    const admin = tableau('cout', 'projet', coutsAdmin);
    expect(cles(admin)).toEqual([
      'p:1',
      'p:1/a:11',
      'p:1/a:11/r:1',
      'p:2',
      'p:2/a:21',
      'p:2/a:21/r:2',
    ]);
    expect(admin.total!.mois[0]!.valeur).toBe(1000);
  });

  it('PZR-4 : « Par ressource », Coût : Carla (aucune charge) garde sa ligne à 0 pour le chef comme pour l’administrateur ; Bob (charge hors portée du chef) : ligne absente pour le chef', () => {
    const enCout = (couts: EntreeTableau['couts']) =>
      construireTableau({
        affichage: 'cout',
        regroupement: 'ressource',
        charge: chargeAvecCarla,
        couts,
        equipes: [],
        finances: true,
      });
    const chef = enCout(coutsChef);
    expect(cles(chef)).toEqual(['r:1', 'r:1/p:1', 'r:1/p:1/a:11', 'r:3']);
    expect(chef.lignes.find((l) => l.cle === 'r:3')!.mois[0]!.valeur).toBe(0);
    expect(chef.lignes.find((l) => l.libelle === 'Bob')).toBeUndefined();
    const admin = enCout(coutsAdmin);
    expect(cles(admin)).toEqual([
      'r:1',
      'r:1/p:1',
      'r:1/p:1/a:11',
      'r:2',
      'r:2/p:2',
      'r:2/p:2/a:21',
      'r:3',
    ]);
    expect(admin.lignes.find((l) => l.cle === 'r:3')!.mois[0]!.valeur).toBe(0);
  });
});
