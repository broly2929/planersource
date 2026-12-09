// Lot arretes-2 (D-339) : fonctions pures du tableau unique de Pilotage (SPEC §12.7 points 6 à 9), ARG-1 à ARG-10.
// Valeurs attendues recopiées de SPEC §12.7 point 16 (ARC-1, ARC-3, ARC-4, ARC-5, ARC-6, ARC-7, ARX-1, ARX-2).
//
// Contrat de `packages/api/src/charge/tableau.ts` (module pur, sans dépendance, importé aussi par le front) :
//   construireTableau({ affichage, regroupement, charge, couts, equipes, finances }) → Tableau
//     { mois, affichage, regroupement, lignes: LigneTableau[] (tout déplié, ordre de l'écran), total: LigneTableau | null }
//     LigneTableau { cle, niveau: 'ressource' | 'projet' | 'activite' | 'disponible', parent: string | null,
//       enfants: string[], profondeur, libelle, secondaire: string | null, titre: string | null,
//       mois: { valeur, texte, incomplet, titre: string | null, alerte }[], mesure: {…} | null, … }
//   lignesVisibles(tableau, deplies: Set<string>) → LigneTableau[] ; clesDepliables(tableau) → string[]
//   CATALOGUE, colonnesProposees(affichage, finances), COLONNES_DEFAUT, normaliserColonnes(brut),
//   basculerColonne(choix, id), deplacerColonne(choix, id, sens), peutDeplacer(choix, id, sens)
//   celluleColonne(tableau, ligne, id) → { texte, alerte, csv: (string | number | null)[] }
//   lignesExport(tableau, colonnes) → { entetes: string[], lignes: Champ[][] }
//   sommeCentimes(valeurs: number[]) → number (somme de montants arrondis au centime, sans dérive flottante)
import { describe, expect, it } from 'vitest';
import { produireCsv } from '../src/export/csv.js';
import {
  basculerColonne,
  CATALOGUE,
  celluleColonne,
  clesDepliables,
  colonnesProposees,
  COLONNES_DEFAUT,
  construireTableau,
  deplacerColonne,
  entetesColonne,
  lignesExport,
  lignesVisibles,
  normaliserColonnes,
  peutDeplacer,
  sommeCentimes,
  type EntreeTableau,
  type LigneTableau,
  type Tableau,
} from '../src/charge/tableau.js';

const NBSP = ' ';
const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
const DISPO = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
const euros = (n: number) => `${n.toFixed(2).replace('.', ',')}${NBSP}€`;
const e0 = (n: number) => euros(n).replace(/(\d)(?=(\d{3})+,)/g, `$1${NBSP}`);

const projetBase = {
  parent_id: null,
  debut_planifie: null,
  fin_planifiee: null,
  clos: false,
};
const activiteBase = { debut_planifie: null, fin_planifiee: null };

/** Données de ARC-1 (lecture 15/02/2027) au format de `GET /api/charge?mesures=oui`. */
function charge(lecture = '2027-02-15', avecSous = false) {
  const l = (r: number, p: number, e: number, mois: string, reel: number, planifie: number) => ({
    ressource_id: r,
    projet_id: p,
    element_id: e,
    mois,
    reel,
    planifie,
  });
  const direct = lecture === '2027-02-20';
  return {
    mois: MOIS,
    date_lecture: lecture,
    ressources: [
      { ressource_id: 3, nom: 'Erin', actif: true, equipe_id: null },
      { ressource_id: 2, nom: 'dave', actif: true, equipe_id: 10 },
      { ressource_id: 1, nom: 'Alice', actif: true, equipe_id: 10 },
    ],
    projets: [
      {
        projet_id: 2,
        code: 'Q',
        nom: 'Projet Q',
        ...projetBase,
        otp_effectif: null,
        chef: 'H',
      },
      {
        projet_id: 1,
        code: 'PT',
        nom: 'Projet test',
        ...projetBase,
        otp_effectif: 'OTP-T',
        chef: 'C',
        debut_planifie: '2027-01-04',
        fin_planifiee: '2027-07-15',
      },
      ...(avecSous
        ? [
            {
              projet_id: 3,
              code: 'aa',
              nom: 'Sous-projet',
              ...projetBase,
              parent_id: 1,
              otp_effectif: 'OTP-T',
              chef: 'C',
              clos: true,
            },
          ]
        : []),
    ],
    activites: [
      {
        element_id: 12,
        projet_id: 1,
        wbs: '2',
        nom: 'Réalisation',
        otp_effectif: 'OTP-T',
        ...activiteBase,
        charge_vendue: 3,
      },
      {
        element_id: 11,
        projet_id: 1,
        wbs: '1',
        nom: 'Conception',
        otp_effectif: 'OTP-T',
        ...activiteBase,
        charge_vendue: 6,
      },
      {
        element_id: 21,
        projet_id: 2,
        wbs: '1',
        nom: 'Support',
        otp_effectif: null,
        ...activiteBase,
        charge_vendue: null,
      },
      ...(avecSous
        ? [
            {
              element_id: 31,
              projet_id: 3,
              wbs: '1',
              nom: 'Étude',
              otp_effectif: 'OTP-T',
              ...activiteBase,
              charge_vendue: null,
            },
          ]
        : []),
    ],
    disponibles: [1, 2, 3].flatMap((r) =>
      MOIS.map((mois, i) => ({ ressource_id: r, mois, disponible: DISPO[i]! })),
    ),
    lignes: [
      l(1, 1, 11, '2027-01', 1, 0),
      l(1, 1, 11, '2027-02', 2, 0.5),
      l(1, 1, 11, '2027-03', 0, 1),
      l(2, 1, 12, '2027-01', 2, 0),
      l(2, 1, 12, '2027-03', 0, 1),
      l(2, 1, 12, '2027-07', 0, 1),
      l(3, 2, 21, '2027-02', 1, 0),
      ...(avecSous ? [l(1, 3, 31, '2027-04', 0, 5)] : []),
    ],
    mesures: [
      direct
        ? {
            ressource_id: 1,
            projet_id: 1,
            element_id: 11,
            realise: 3,
            realise_non_valide: 2,
            reste: 1.5,
            terminaison: 4.5,
          }
        : {
            ressource_id: 1,
            projet_id: 1,
            element_id: 11,
            realise: 2,
            realise_non_valide: 1,
            reste: 2.5,
            terminaison: 4.5,
          },
      {
        ressource_id: 2,
        projet_id: 1,
        element_id: 12,
        realise: 2,
        realise_non_valide: 0,
        reste: 2,
        terminaison: 4,
      },
      {
        ressource_id: 3,
        projet_id: 2,
        element_id: 21,
        realise: 1,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 1,
      },
      ...(avecSous
        ? [
            {
              ressource_id: 1,
              projet_id: 3,
              element_id: 31,
              realise: 0,
              realise_non_valide: 0,
              reste: 5,
              terminaison: 5,
            },
          ]
        : []),
    ],
  };
}

/** Coûts fins de ARC-1 / ARC-7 (SPEC §12.7 point 16), lecture 15/02/2027. */
function couts() {
  const l = (r: number, p: number, e: number, mois: string, v: number[], tm = false) => ({
    ressource_id: r,
    projet_id: p,
    element_id: e,
    mois,
    realise: v[0]!,
    realise_non_valide: v[1]!,
    reste: v[2]!,
    cout: v[3]!,
    taux_manquant: tm,
  });
  return {
    mois: MOIS,
    date_lecture: '2027-02-15',
    lignes: [
      l(1, 1, 11, '2027-01', [600, 0, 0, 600]),
      l(1, 1, 11, '2027-02', [400, 400, 600, 1000]),
      l(1, 1, 11, '2027-03', [0, 0, 700, 700]),
      l(2, 1, 12, '2027-01', [800, 0, 0, 800]),
      l(2, 1, 12, '2027-03', [0, 0, 400, 400]),
      l(2, 1, 12, '2027-07', [0, 0, 0, 0], true),
      l(3, 2, 21, '2027-02', [0, 0, 0, 0]),
    ],
    mesures: [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        realise: 1000,
        realise_non_valide: 400,
        reste: 1300,
        terminaison: 2300,
        taux_manquant: false,
      },
      {
        ressource_id: 2,
        projet_id: 1,
        element_id: 12,
        realise: 800,
        realise_non_valide: 0,
        reste: 400,
        terminaison: 1200,
        taux_manquant: true,
      },
      {
        ressource_id: 3,
        projet_id: 2,
        element_id: 21,
        realise: 0,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 0,
        taux_manquant: false,
      },
    ],
    taux_du_jour: [
      { ressource_id: 1, montant: 400, source: 'equipe' as const },
      { ressource_id: 2, montant: 400, source: 'equipe' as const },
      { ressource_id: 3, montant: null, source: null },
    ],
  };
}

function tableau(
  affichage: 'charge' | 'cout',
  regroupement: 'ressource' | 'projet',
  options: { lecture?: string; sous?: boolean; finances?: boolean } = {},
): Tableau {
  const entree: EntreeTableau = {
    affichage,
    regroupement,
    charge: charge(options.lecture, options.sous === true) as EntreeTableau['charge'],
    couts: affichage === 'cout' ? (couts() as EntreeTableau['couts']) : null,
    equipes: [{ id: 10, nom: 'Dev' }],
    finances: options.finances ?? true,
  };
  return construireTableau(entree);
}

const valeurs = (l: LigneTableau) => l.mois.map((m) => m.valeur);
const trouver = (t: Tableau, niveau: string, libelle: string, parent?: string): LigneTableau => {
  const l = t.lignes.find(
    (x) =>
      x.niveau === niveau && x.libelle === libelle && (parent === undefined || x.parent === parent),
  );
  if (!l) throw new Error(`ligne absente : ${niveau} ${libelle}`);
  return l;
};
const complet = (...debut: number[]) => [
  ...debut,
  ...Array.from({ length: 12 - debut.length }, () => 0),
];

describe('Tableau unique : « Par ressource » (SPEC §12.7 points 6 à 8)', () => {
  it('ARG-1 : Charge : ressources triées, charge par mois, Disponible, colonnes disponible et écart (ARC-6)', () => {
    const t = tableau('charge', 'ressource');
    const racines = t.lignes.filter((l) => l.parent === null && l.niveau === 'ressource');
    expect(racines.map((l) => l.libelle)).toEqual(['Alice', 'dave', 'Erin']);
    expect(valeurs(trouver(t, 'ressource', 'Alice'))).toEqual(complet(1, 2.5, 1));
    expect(valeurs(trouver(t, 'ressource', 'dave'))).toEqual(complet(2, 0, 1, 0, 0, 0, 1));
    expect(valeurs(trouver(t, 'ressource', 'Erin'))).toEqual(complet(0, 1));
    const alice = trouver(t, 'ressource', 'Alice');
    expect(celluleColonne(t, alice, 'ressource.disponible').texte).toBe('261');
    expect(celluleColonne(t, alice, 'ressource.ecart').texte).toBe('256,5');
    // Ligne « Disponible » juste après chaque ressource, valeurs = disponible du mois.
    const i = t.lignes.indexOf(alice);
    const dispo = t.lignes[i + 1]!;
    expect(dispo.niveau).toBe('disponible');
    expect(dispo.libelle).toBe('Disponible');
    expect(valeurs(dispo)).toEqual(DISPO);
    expect(t.lignes.filter((l) => l.niveau === 'disponible')).toHaveLength(3);
    // Cellule : format 1 décimale, title de §7 point 7, surcharge si écart négatif.
    expect(alice.mois[1]!.texte).toBe('2,5');
    expect(alice.mois[1]!.titre).toBe('Charge 2,5 j, disponible 20 j, écart 17,5 j');
    expect(alice.mois.every((m) => !m.alerte)).toBe(true);
    expect(t.total).toBeNull();
  });

  it("ARG-12 : surcharge : un mois dont la charge dépasse le disponible porte l'alerte", () => {
    const c = charge();
    c.lignes.push({
      ressource_id: 3,
      projet_id: 2,
      element_id: 21,
      mois: '2027-05',
      reel: 300,
      planifie: 0,
    });
    const t = construireTableau({
      affichage: 'charge',
      regroupement: 'ressource',
      charge: c as EntreeTableau['charge'],
      couts: null,
      equipes: [],
      finances: true,
    });
    const erin = trouver(t, 'ressource', 'Erin');
    expect(erin.mois[4]!.alerte).toBe(true);
    expect(erin.mois[1]!.alerte).toBe(false);
    expect(celluleColonne(t, erin, 'ressource.ecart').alerte).toBe(true);
  });

  it('ARG-2 : Coût : taux du jour, montants, total, incomplet, title, aucune ligne Disponible (ARC-7)', () => {
    const t = tableau('cout', 'ressource');
    const alice = trouver(t, 'ressource', 'Alice');
    const dave = trouver(t, 'ressource', 'dave');
    const erin = trouver(t, 'ressource', 'Erin');
    expect(t.lignes.some((l) => l.niveau === 'disponible')).toBe(false);
    expect(celluleColonne(t, alice, 'ressource.taux').texte).toBe(`${euros(400)} (équipe)`);
    expect(celluleColonne(t, dave, 'ressource.taux').texte).toBe(`${euros(400)} (équipe)`);
    expect(celluleColonne(t, erin, 'ressource.taux').texte).toBe('—');
    expect(valeurs(alice)).toEqual(complet(600, 1000, 700));
    expect(alice.mois[1]!.texte).toBe(euros(1000).replace('1000', `1${NBSP}000`));
    expect(alice.mois[1]!.titre).toBe(`Réalisé ${euros(400)}, reste ${euros(600)}`);
    expect(celluleColonne(t, alice, 'mesure.total').texte).toBe(e0(2300));
    expect(alice.mesure?.incomplet).toBe(false);
    expect(valeurs(dave)).toEqual(complet(800, 0, 400, 0, 0, 0, 0));
    expect(dave.mois.map((m) => m.incomplet)).toEqual(MOIS.map((_, i) => i === 6));
    expect(celluleColonne(t, dave, 'mesure.total').texte).toBe(e0(1200));
    expect(dave.mesure?.incomplet).toBe(true);
    expect(valeurs(erin)).toEqual(complet(0, 0));
    expect(erin.mois.every((m) => !m.incomplet)).toBe(true);
  });
});

describe('Tableau unique : « Par projet » (SPEC §12.7 points 6, 7 et 3)', () => {
  it('ARG-3-r1 : Charge : tri, sous-projet en ligne propre, libellés, mesures et total (ARX-1)', () => {
    const t = tableau('charge', 'projet', { sous: true });
    const racines = t.lignes.filter((l) => l.parent === null);
    expect(racines.map((l) => l.libelle)).toEqual(['Sous-projet', 'Projet test', 'Projet Q']);
    expect(racines.every((l) => l.niveau === 'projet')).toBe(true);
    const pt = trouver(t, 'projet', 'Projet test');
    expect(pt.titre).toBe('PT');
    expect(pt.secondaire).toBe('OTP-T');
    expect(trouver(t, 'projet', 'Projet Q').secondaire).toBeNull();
    expect(valeurs(pt)).toEqual(complet(3, 2.5, 2, 0, 0, 0, 1));
    // Pas de cumul du sous-projet (5 j en 04/2027) dans le parent.
    expect(pt.mois[3]!.valeur).toBe(0);
    expect(valeurs(trouver(t, 'projet', 'Sous-projet'))).toEqual(complet(0, 0, 0, 5));
    expect(pt.enfants.map((c) => t.lignes.find((x) => x.cle === c)!.libelle)).toEqual([
      '1 Conception',
      '2 Réalisation',
    ]);
    const a1 = trouver(t, 'activite', '1 Conception');
    expect(a1.enfants.map((c) => t.lignes.find((x) => x.cle === c)!.libelle)).toEqual(['Alice']);
    expect(trouver(t, 'activite', '2 Réalisation').enfants).toHaveLength(1);
    expect(celluleColonne(t, pt, 'mesure.realise').texte).toBe('4');
    expect(celluleColonne(t, pt, 'mesure.reste').texte).toBe('4,5');
    expect(celluleColonne(t, pt, 'mesure.terminaison').texte).toBe('8,5');
    expect(
      celluleColonne(t, trouver(t, 'ressource', 'Alice', a1.cle), 'mesure.realise').texte,
    ).toBe('2');
    // Total = somme des lignes de projet.
    expect(t.total?.libelle).toBe('Total');
    expect(valeurs(t.total!)).toEqual(complet(3, 3.5, 2, 5, 0, 0, 1));
    expect(celluleColonne(t, t.total!, 'mesure.total').texte).toBe('14,5');
  });

  it('ARG-13 : homonymes : « nom (code) » ; Coût : seules les paires de la portée financière', () => {
    const c = charge();
    c.projets[0]!.nom = 'Projet test';
    const t = construireTableau({
      affichage: 'charge',
      regroupement: 'projet',
      charge: c as EntreeTableau['charge'],
      couts: null,
      equipes: [],
      finances: true,
    });
    expect(t.lignes.filter((l) => l.parent === null).map((l) => l.libelle)).toEqual([
      'Projet test (PT)',
      'Projet test (Q)',
    ]);
    // Coût : Q hors portée (aucune ligne de coût) : la ligne disparaît.
    const k = couts();
    k.lignes = k.lignes.filter((x) => x.projet_id === 1);
    k.mesures = k.mesures.filter((x) => x.projet_id === 1);
    const tc = construireTableau({
      affichage: 'cout',
      regroupement: 'projet',
      charge: charge() as EntreeTableau['charge'],
      couts: k as EntreeTableau['couts'],
      equipes: [],
      finances: true,
    });
    expect(tc.lignes.filter((l) => l.parent === null).map((l) => l.libelle)).toEqual([
      'Projet test',
    ]);
    expect(valeurs(tc.total!)).toEqual(complet(1400, 1000, 1100, 0, 0, 0, 0));
  });

  it('ARG-4 : vendu et écart à terminaison en jours, projets et activités de « Par projet » seulement (ARC-3, ARC-5)', () => {
    const t = tableau('charge', 'projet');
    const pt = trouver(t, 'projet', 'Projet test');
    const q = trouver(t, 'projet', 'Projet Q');
    expect(celluleColonne(t, pt, 'mesure.vendu').texte).toBe('9');
    expect(celluleColonne(t, pt, 'mesure.ecart_terminaison').texte).toBe('0,5');
    const a1 = trouver(t, 'activite', '1 Conception');
    const a2 = trouver(t, 'activite', '2 Réalisation');
    expect(celluleColonne(t, a1, 'mesure.vendu').texte).toBe('6');
    expect(celluleColonne(t, a1, 'mesure.ecart_terminaison').texte).toBe('1,5');
    expect(celluleColonne(t, a2, 'mesure.vendu').texte).toBe('3');
    expect(celluleColonne(t, a2, 'mesure.ecart_terminaison').texte).toBe('−1');
    expect(celluleColonne(t, a2, 'mesure.ecart_terminaison').alerte).toBe(true);
    expect(celluleColonne(t, q, 'mesure.vendu').texte).toBe('—');
    expect(celluleColonne(t, q, 'mesure.ecart_terminaison').texte).toBe('—');
    const dave = trouver(t, 'ressource', 'dave', a2.cle);
    expect(celluleColonne(t, dave, 'mesure.vendu').texte).toBe('—');
    // Coût : jours dans les deux modes.
    const tc = tableau('cout', 'projet');
    expect(celluleColonne(tc, trouver(tc, 'projet', 'Projet test'), 'mesure.vendu').texte).toBe(
      '9',
    );
    // « Par ressource » : sans objet.
    const tr = tableau('charge', 'ressource');
    expect(celluleColonne(tr, trouver(tr, 'ressource', 'Alice'), 'mesure.vendu').texte).toBe('—');
    expect(celluleColonne(tr, trouver(tr, 'activite', '1 Conception'), 'mesure.vendu').texte).toBe(
      '—',
    );
    // Sans finances : aucune valeur (la clé `charge_vendue` est absente des activités).
    const sans = charge();
    for (const a of sans.activites) delete (a as { charge_vendue?: unknown }).charge_vendue;
    const ts = construireTableau({
      affichage: 'charge',
      regroupement: 'projet',
      charge: sans as unknown as EntreeTableau['charge'],
      couts: null,
      equipes: [],
      finances: false,
    });
    expect(celluleColonne(ts, trouver(ts, 'projet', 'Projet test'), 'mesure.vendu').texte).toBe(
      '—',
    );
  });
});

describe('Tableau unique : paires sans charge (SPEC §12.7 point 6)', () => {
  it('ARG-11 : une paire sans charge non nulle dans les 12 mois n’est pas une ligne ; la ressource reste listée', () => {
    const c = charge();
    c.lignes.push({
      ressource_id: 3,
      projet_id: 1,
      element_id: 11,
      mois: '2027-06',
      reel: 0,
      planifie: 0,
    });
    for (const regroupement of ['ressource', 'projet'] as const) {
      const t = construireTableau({
        affichage: 'charge',
        regroupement,
        charge: c as EntreeTableau['charge'],
        couts: null,
        equipes: [],
        finances: true,
      });
      const erin = t.lignes.filter((l) => l.niveau === 'ressource' && l.libelle === 'Erin');
      if (regroupement === 'ressource') {
        expect(erin).toHaveLength(1);
        // Erin n'a que le projet Q : la paire à zéro (Erin, activité 11 de PT) n'ajoute aucun projet.
        expect(trouver(t, 'ressource', 'Erin').enfants).toHaveLength(1);
      } else {
        expect(erin).toHaveLength(1);
        expect(t.lignes.filter((l) => l.niveau === 'ressource')).toHaveLength(3);
      }
    }
  });
});

describe('Tableau unique : replis, catalogue, choix de colonnes (SPEC §12.7 points 7 et 8)', () => {
  it('ARG-5 : replis et « Tout déplier » dans les deux regroupements ; « Disponible » toujours visible', () => {
    const tr = tableau('charge', 'ressource');
    const replie = lignesVisibles(tr, new Set());
    expect(replie.map((l) => `${l.niveau}:${l.libelle}`)).toEqual([
      'ressource:Alice',
      'disponible:Disponible',
      'ressource:dave',
      'disponible:Disponible',
      'ressource:Erin',
      'disponible:Disponible',
    ]);
    const alice = trouver(tr, 'ressource', 'Alice');
    const un = lignesVisibles(tr, new Set([alice.cle]));
    expect(un.map((l) => l.libelle).slice(0, 4)).toEqual([
      'Alice',
      'Disponible',
      'Projet test',
      'dave',
    ]);
    const tout = lignesVisibles(tr, new Set(clesDepliables(tr)));
    expect(tout.filter((l) => l.niveau === 'activite')).toHaveLength(3);
    expect(tout.filter((l) => l.niveau === 'disponible')).toHaveLength(3);
    expect(clesDepliables(tr).sort()).toEqual(
      tr.lignes
        .filter((l) => l.enfants.length > 0)
        .map((l) => l.cle)
        .sort(),
    );

    const tp = tableau('charge', 'projet');
    expect(lignesVisibles(tp, new Set()).map((l) => l.libelle)).toEqual([
      'Projet test',
      'Projet Q',
    ]);
    const pt = trouver(tp, 'projet', 'Projet test');
    expect(lignesVisibles(tp, new Set([pt.cle])).map((l) => l.libelle)).toEqual([
      'Projet test',
      '1 Conception',
      '2 Réalisation',
      'Projet Q',
    ]);
    const touts = lignesVisibles(tp, new Set(clesDepliables(tp)));
    expect(touts.map((l) => l.niveau)).toEqual([
      'projet',
      'activite',
      'ressource',
      'activite',
      'ressource',
      'projet',
      'activite',
      'ressource',
    ]);
  });

  it('ARG-6-r2 : catalogue du point 8, colonnes proposées, défauts', () => {
    const attendu: [string, string][] = [
      ['ressource.equipe', 'Équipe'],
      ['ressource.taux', 'Taux du jour'],
      ['ressource.disponible', 'Disponible (12 mois)'],
      ['ressource.ecart', 'Écart (12 mois)'],
      ['projet.code', 'Code'],
      ['projet.otp', "Code d'imputation"],
      ['projet.chef', 'Chef de projet'],
      ['projet.debut', 'Début planifié'],
      ['projet.fin', 'Fin planifiée'],
      ['projet.clos', 'Clos'],
      ['activite.wbs', 'WBS'],
      ['activite.otp', "Code d'imputation effectif"],
      ['activite.debut', 'Début planifié'],
      ['activite.fin', 'Fin planifiée'],
      ['mesure.total', 'Total de la période'],
      ['mesure.realise', 'Réalisé à date'],
      ['mesure.reste', 'Reste à faire'],
      ['mesure.terminaison', 'Terminaison'],
      ['mesure.vendu', 'Vendu (j)'],
      ['mesure.ecart_terminaison', 'Écart à terminaison (j)'],
    ];
    expect(CATALOGUE.map((c) => [c.id, c.libelle])).toEqual(attendu);
    // Libellés du menu : les quatre libellés répétés portent le niveau (choix à ratifier, D-339).
    expect(
      CATALOGUE.filter((c) => c.libelleMenu !== c.libelle).map((c) => [c.id, c.libelleMenu]),
    ).toEqual([
      ['projet.debut', 'Début planifié (projet)'],
      ['projet.fin', 'Fin planifiée (projet)'],
      ['activite.debut', 'Début planifié (activité)'],
      ['activite.fin', 'Fin planifiée (activité)'],
    ]);
    const ids = (a: 'charge' | 'cout', f: boolean) => colonnesProposees(a, f).map((c) => c.id);
    expect(ids('cout', true)).toEqual(attendu.map((x) => x[0]));
    expect(ids('charge', true)).not.toContain('ressource.taux');
    expect(ids('charge', true)).toContain('mesure.vendu');
    for (const a of ['charge', 'cout'] as const) {
      expect(ids(a, false)).not.toContain('mesure.vendu');
      expect(ids(a, false)).not.toContain('mesure.ecart_terminaison');
    }
    // Révision ARG-6-r2 (D-271, D-415) : défaut de « Par équipe » ajouté, aucune colonne (SPEC §12.7 point 42 i).
    expect(COLONNES_DEFAUT).toEqual({ ressource: [], projet: ['mesure.total'], equipe: [] });
  });

  it('ARG-7 : choix : inconnu et doublon ignorés, ajout en fin, retrait, Monter et Descendre', () => {
    expect(normaliserColonnes(['projet.otp', 'x', 'projet.otp', 'mesure.reste', 3, null])).toEqual([
      'projet.otp',
      'mesure.reste',
    ]);
    expect(normaliserColonnes('autre')).toEqual([]);
    expect(normaliserColonnes(undefined)).toEqual([]);
    expect(basculerColonne(['projet.otp'], 'mesure.reste')).toEqual(['projet.otp', 'mesure.reste']);
    expect(basculerColonne(['projet.otp', 'mesure.reste'], 'projet.otp')).toEqual(['mesure.reste']);
    const c = ['projet.otp', 'mesure.reste', 'projet.code'];
    expect(deplacerColonne(c, 'projet.code', -1)).toEqual([
      'projet.otp',
      'projet.code',
      'mesure.reste',
    ]);
    expect(deplacerColonne(c, 'projet.otp', 1)).toEqual([
      'mesure.reste',
      'projet.otp',
      'projet.code',
    ]);
    expect(deplacerColonne(c, 'projet.otp', -1)).toEqual(c);
    expect(deplacerColonne(c, 'projet.code', 1)).toEqual(c);
    expect(peutDeplacer(c, 'projet.otp', -1)).toBe(false);
    expect(peutDeplacer(c, 'projet.otp', 1)).toBe(true);
    expect(peutDeplacer(c, 'projet.code', 1)).toBe(false);
    expect(peutDeplacer(c, 'projet.code', -1)).toBe(true);
    expect(peutDeplacer(c, 'mesure.total', 1)).toBe(false);
  });

  it('ARG-8-r1 : valeurs de colonnes : réalisé à date (ARC-4), sans objet, clos, dates, alerte', () => {
    const t = tableau('charge', 'projet', { lecture: '2027-02-20' });
    const a1 = trouver(t, 'activite', '1 Conception');
    const alice = trouver(t, 'ressource', 'Alice', a1.cle);
    expect(celluleColonne(t, alice, 'mesure.realise').texte).toBe('3');
    expect(celluleColonne(t, alice, 'mesure.reste').texte).toBe('1,5');
    expect(celluleColonne(t, alice, 'mesure.terminaison').texte).toBe('4,5');
    expect(celluleColonne(t, alice, 'mesure.realise').csv).toEqual([3]);
    // Sans non validé : valeur seule.
    const a2 = trouver(t, 'activite', '2 Réalisation');
    expect(celluleColonne(t, a2, 'mesure.realise').texte).toBe('2');
    expect(celluleColonne(t, a2, 'mesure.realise').csv).toEqual([2]);
    // Niveaux : « — » hors niveau.
    const pt = trouver(t, 'projet', 'Projet test');
    expect(celluleColonne(t, pt, 'projet.code').texte).toBe('PT');
    expect(celluleColonne(t, pt, 'projet.otp').texte).toBe('OTP-T');
    expect(celluleColonne(t, pt, 'projet.chef').texte).toBe('C');
    expect(celluleColonne(t, pt, 'projet.debut').texte).toBe('04/01/2027');
    expect(celluleColonne(t, pt, 'projet.fin').texte).toBe('15/07/2027');
    expect(celluleColonne(t, pt, 'projet.clos').texte).toBe('');
    expect(celluleColonne(t, pt, 'activite.wbs').texte).toBe('—');
    expect(celluleColonne(t, pt, 'ressource.equipe').texte).toBe('—');
    expect(celluleColonne(t, a1, 'activite.wbs').texte).toBe('1');
    expect(celluleColonne(t, a1, 'activite.otp').texte).toBe('OTP-T');
    expect(celluleColonne(t, a1, 'activite.debut').texte).toBe('—');
    expect(celluleColonne(t, a1, 'projet.code').texte).toBe('—');
    expect(celluleColonne(t, alice, 'ressource.equipe').texte).toBe('Dev');
    expect(celluleColonne(t, alice, 'ressource.disponible').texte).toBe('—');
    expect(celluleColonne(t, alice, 'ressource.ecart').texte).toBe('—');
    const sp = tableau('charge', 'projet', { sous: true });
    expect(celluleColonne(sp, trouver(sp, 'projet', 'Sous-projet'), 'projet.clos').texte).toBe(
      'Oui',
    );
    // Coût : réalisé à date en euros (J = 20/02/2027 simulé par les mesures de coût de la lecture).
    const k = couts();
    k.date_lecture = '2027-02-20';
    k.mesures[0] = {
      ...k.mesures[0]!,
      realise: 1400,
      realise_non_valide: 800,
      reste: 900,
      terminaison: 2300,
    };
    const tc = construireTableau({
      affichage: 'cout',
      regroupement: 'projet',
      charge: charge('2027-02-20') as EntreeTableau['charge'],
      couts: k as EntreeTableau['couts'],
      equipes: [],
      finances: true,
    });
    const ac = trouver(tc, 'activite', '1 Conception');
    const al = trouver(tc, 'ressource', 'Alice', ac.cle);
    expect(celluleColonne(tc, al, 'mesure.realise').texte).toBe(e0(1400));
    expect(celluleColonne(tc, al, 'mesure.reste').texte).toBe(euros(900));
  });

  it('SNV-3-r1 : cellule « Réalisé à date » : valeur seule, sans « (dont non validé : Y) », en jours et en euros ; la donnée `realise_non_valide` reste dans la mesure ; un seul en-tête d’export (D-402)', () => {
    const t = tableau('charge', 'projet', { lecture: '2027-02-20' });
    const a1 = trouver(t, 'activite', '1 Conception');
    const alice = trouver(t, 'ressource', 'Alice', a1.cle);
    expect(alice.mesure?.realise_non_valide).toBe(2);
    expect(celluleColonne(t, alice, 'mesure.realise').texte).toBe('3');
    expect(celluleColonne(t, alice, 'mesure.realise').csv).toEqual([3]);
    expect(entetesColonne('mesure.realise')).toEqual(['Réalisé à date']);

    const k = couts();
    k.date_lecture = '2027-02-20';
    k.mesures[0] = { ...k.mesures[0]!, realise: 1400, realise_non_valide: 800, reste: 900 };
    const tc = construireTableau({
      affichage: 'cout',
      regroupement: 'projet',
      charge: charge('2027-02-20') as EntreeTableau['charge'],
      couts: k as EntreeTableau['couts'],
      equipes: [],
      finances: true,
    });
    const al = trouver(tc, 'ressource', 'Alice', trouver(tc, 'activite', '1 Conception').cle);
    expect(celluleColonne(tc, al, 'mesure.realise').texte).toBe(e0(1400));
    expect(celluleColonne(tc, al, 'mesure.realise').csv).toEqual([1400]);
  });

  it('ARG-9 : arrondi : un montant agrégé est la somme des montants de ses lignes arrondies (D-339 (0))', () => {
    expect(sommeCentimes([0.1, 0.2])).toBe(0.3);
    expect(sommeCentimes([33.33, 33.33, 33.33])).toBe(99.99);
    expect(sommeCentimes([])).toBe(0);
    expect(sommeCentimes([0.07, 0.01])).toBe(0.08);
    // Le total affiché égale la somme des lignes visibles, centime par centime.
    const k = couts();
    k.lignes = [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        mois: '2027-01',
        realise: 0.1,
        realise_non_valide: 0,
        reste: 0,
        cout: 0.1,
        taux_manquant: false,
      },
      {
        ressource_id: 2,
        projet_id: 1,
        element_id: 12,
        mois: '2027-01',
        realise: 0.2,
        realise_non_valide: 0,
        reste: 0,
        cout: 0.2,
        taux_manquant: false,
      },
      {
        ressource_id: 3,
        projet_id: 2,
        element_id: 21,
        mois: '2027-01',
        realise: 33.33,
        realise_non_valide: 0,
        reste: 0,
        cout: 33.33,
        taux_manquant: false,
      },
    ];
    k.mesures = [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        realise: 0.1,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 0.1,
        taux_manquant: false,
      },
      {
        ressource_id: 2,
        projet_id: 1,
        element_id: 12,
        realise: 0.2,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 0.2,
        taux_manquant: false,
      },
      {
        ressource_id: 3,
        projet_id: 2,
        element_id: 21,
        realise: 33.33,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 33.33,
        taux_manquant: false,
      },
    ];
    const c = charge();
    c.lignes = [
      { ressource_id: 1, projet_id: 1, element_id: 11, mois: '2027-01', reel: 1, planifie: 0 },
      { ressource_id: 2, projet_id: 1, element_id: 12, mois: '2027-01', reel: 1, planifie: 0 },
      { ressource_id: 3, projet_id: 2, element_id: 21, mois: '2027-01', reel: 1, planifie: 0 },
    ];
    const t = construireTableau({
      affichage: 'cout',
      regroupement: 'projet',
      charge: c as EntreeTableau['charge'],
      couts: k as EntreeTableau['couts'],
      equipes: [],
      finances: true,
    });
    const pt = trouver(t, 'projet', 'Projet test');
    expect(pt.mois[0]!.valeur).toBe(0.3);
    expect(t.total!.mois[0]!.valeur).toBe(33.63);
    expect(celluleColonne(t, t.total!, 'mesure.total').texte).toBe(euros(33.63));
    const visibles = lignesVisibles(t, new Set()).filter((l) => l.niveau === 'projet');
    expect(sommeCentimes(visibles.map((l) => l.mois[0]!.valeur))).toBe(t.total!.mois[0]!.valeur);
  });
});

describe("Tableau unique : lignes d'export (SPEC §12.7 point 9)", () => {
  const csv = (t: Tableau, colonnes: string[]) => {
    const { entetes, lignes } = lignesExport(t, colonnes);
    return produireCsv(entetes, lignes);
  };
  const SANS_BOM = (s: string) => s.replace(/^﻿/, '');

  it('ARG-10-r1 : ARX-2 (Coût, Par projet, vendu et écart), ARX-1 sans arrêté (Charge), Par ressource avec Disponible', () => {
    const cout = csv(tableau('cout', 'projet'), ['mesure.vendu', 'mesure.ecart_terminaison']);
    expect(SANS_BOM(cout).split('\r\n')).toEqual([
      'Projet;Activité;Ressource;Vendu (j);Écart à terminaison (j);01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027',
      'PT · Projet test;;;9;0,5;1400;1000;1100;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;1 Conception;;6;1,5;600;1000;700;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;1 Conception;Alice;;;600;1000;700;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;;3;-1;800;0;400;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;dave;;;800;0;400;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;;;;;0;0;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;;;;0;0;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;Erin;;;0;0;0;0;0;0;0;0;0;0;0;0',
      '',
    ]);
    expect(cout.startsWith('﻿')).toBe(true);

    const charge1 = csv(tableau('charge', 'projet'), [
      'mesure.realise',
      'mesure.reste',
      'mesure.terminaison',
    ]);
    expect(SANS_BOM(charge1).split('\r\n')).toEqual([
      'Projet;Activité;Ressource;Réalisé à date;Reste à faire;Terminaison;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027',
      'PT · Projet test;;;4;4,5;8,5;3;2,5;2;0;0;0;1;0;0;0;0;0',
      'PT · Projet test;1 Conception;;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;1 Conception;Alice;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;dave;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
      'Q · Projet Q;;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;Erin;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      '',
    ]);

    const res = SANS_BOM(csv(tableau('charge', 'ressource'), [])).split('\r\n');
    expect(res.slice(0, 8)).toEqual([
      'Ressource;Projet;Activité;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027',
      'Alice;;;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'Alice;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
      'Alice;Écart;;20;17,5;22;22;21;22;22;22;22;21;22;23',
      'Alice;PT · Projet test;;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'Alice;PT · Projet test;1 Conception;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'dave;;;2;0;1;0;0;0;1;0;0;0;0;0',
      'dave;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
    ]);
  });

  it("ARG-14-r1 : colonnes de ressource et de projet dans l'ordre demandé ; Coût : taux du jour", () => {
    const a = lignesExport(tableau('charge', 'projet'), [
      'projet.otp',
      'projet.code',
      'mesure.total',
    ]);
    expect(a.entetes.slice(0, 6)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      "Code d'imputation",
      'Code',
      'Total de la période',
    ]);
    expect(a.lignes[0]!.slice(0, 6)).toEqual(['PT · Projet test', '', '', 'OTP-T', 'PT', 8.5]);
    const b = lignesExport(tableau('cout', 'ressource'), ['ressource.taux', 'ressource.equipe']);
    expect(b.entetes.slice(0, 5)).toEqual([
      'Ressource',
      'Projet',
      'Activité',
      'Taux du jour',
      'Équipe',
    ]);
    expect(b.lignes[0]!.slice(0, 5)).toEqual(['Alice', '', '', 400, 'Dev']);
    expect(b.lignes.find((l) => l[0] === 'Erin')!.slice(3, 5)).toEqual([null, null]);
  });
});
