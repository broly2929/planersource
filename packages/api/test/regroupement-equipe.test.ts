// Lot regroupement-equipe (D-415) : fonctions pures du tableau de Pilotage, regroupement « Par équipe » (SPEC §12.7
// point 42). RGE-1 à RGE-9 (docs/tests.md, section « Lot regroupement-equipe (D-415) »). Valeurs attendues recopiées
// des cas RGC-1 à RGC-6 (point 42 l), jamais recalculées.
//
// Jeu (point 42 l) au format de `GET /api/charge?mesures=oui` (J = 15/01/2027) : équipes « alpha » (10 : Alice 1, Bob 2),
// « Zeta » (20 : Chloé 3), « Vide » (30, aucun membre) ; Dan (4) sans équipe. P1 (1) « Projet un » : « 1 Analyse » (11,
// Alice : imputé 2, planifié 3), « 2 Développement » (12, Bob : 4) ; P2 (2) « Projet deux » : « 1 Support » (21, Alice :
// 3), « 2 Recette » (22, Dan : 2) ; P3 (3) « Projet trois » : « 1 Étude » (31, Chloé : 10 en janvier, 2 en février).
// Taux : Alice 500, Bob 400, Chloé 600, Dan 300. Chef C ne voit les montants que de P1.
import { describe, expect, it } from 'vitest';
import { produireCsv } from '../src/export/csv.js';
import {
  CATALOGUE,
  celluleColonne,
  clesDepliables,
  COLONNES_DEFAUT,
  construireTableau,
  lignesExport,
  lignesVisibles,
  type Affichage,
  type EntreeTableau,
  type LigneTableau,
  type Regroupement,
  type Tableau,
} from '../src/charge/tableau.js';

// Révision RGE-4-r1 (D-271, D-415) : espace insécable U+00A0 de `formaterMonnaie` (une espace simple était écrite).
const NBSP = '\u00a0';
const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
const DISPO = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
const e0 = (n: number) =>
  `${n.toFixed(2).replace('.', ',')}${NBSP}€`.replace(/(\d)(?=(\d{3})+,)/g, `$1${NBSP}`);

const projet = (projet_id: number, code: string, nom: string) => ({
  projet_id,
  code,
  nom,
  parent_id: null,
  otp_effectif: `OTP-${code}`,
  chef: 'Chef C',
  debut_planifie: '2027-01-04',
  fin_planifiee: '2027-02-26',
  clos: false,
});
const activite = (element_id: number, projet_id: number, wbs: string, nom: string) => ({
  element_id,
  projet_id,
  wbs,
  nom,
  otp_effectif: null,
  debut_planifie: '2027-01-04',
  fin_planifiee: '2027-02-26',
});
/** Paires du jeu : [ressource, projet, activité, mois, réel, planifié]. */
const PAIRES: [number, number, number, string, number, number][] = [
  [1, 1, 11, '2027-01', 2, 3],
  [2, 1, 12, '2027-01', 0, 4],
  [1, 2, 21, '2027-01', 0, 3],
  [4, 2, 22, '2027-01', 0, 2],
  [3, 3, 31, '2027-01', 0, 10],
  [3, 3, 31, '2027-02', 0, 2],
];
const TAUX: Record<number, number> = { 1: 500, 2: 400, 3: 600, 4: 300 };
const RESSOURCES = [
  { ressource_id: 4, nom: 'Dan', actif: true, equipe_id: null },
  { ressource_id: 3, nom: 'Chloé', actif: true, equipe_id: 20 },
  { ressource_id: 2, nom: 'Bob', actif: true, equipe_id: 10 },
  { ressource_id: 1, nom: 'Alice', actif: true, equipe_id: 10 },
];
const EQUIPES = [
  { id: 20, nom: 'Zeta' },
  { id: 10, nom: 'alpha' },
  { id: 30, nom: 'Vide' },
];

/** Données fines du jeu, réduites aux ressources données (filtre « Équipe » appliqué par l'API). */
function charge(ressources: number[] = [1, 2, 3, 4]): EntreeTableau['charge'] {
  const paires = PAIRES.filter((p) => ressources.includes(p[0]));
  const mesure = (r: number, e: number) => {
    const ps = paires.filter((p) => p[0] === r && p[2] === e);
    const realise = ps.reduce((s, p) => s + p[4], 0);
    const reste = ps.reduce((s, p) => s + p[5], 0);
    return { realise, reste };
  };
  const cles = [...new Set(paires.map((p) => `${p[0]}:${p[1]}:${p[2]}`))].map((c) =>
    c.split(':').map(Number),
  );
  return {
    mois: MOIS,
    date_lecture: '2027-01-15',
    ressources: RESSOURCES.filter((r) => ressources.includes(r.ressource_id)),
    projets: [
      projet(1, 'P1', 'Projet un'),
      projet(2, 'P2', 'Projet deux'),
      projet(3, 'P3', 'Projet trois'),
    ],
    activites: [
      activite(11, 1, '1', 'Analyse'),
      activite(12, 1, '2', 'Développement'),
      activite(21, 2, '1', 'Support'),
      activite(22, 2, '2', 'Recette'),
      activite(31, 3, '1', 'Étude'),
    ],
    disponibles: ressources.flatMap((r) =>
      MOIS.map((mois, i) => ({ ressource_id: r, mois, disponible: DISPO[i]! })),
    ),
    lignes: paires.map(([r, p, e, mois, reel, planifie]) => ({
      ressource_id: r,
      projet_id: p,
      element_id: e,
      mois,
      reel,
      planifie,
    })),
    mesures: cles.map(([r, p, e]) => {
      const m = mesure(r!, e!);
      return {
        ressource_id: r!,
        projet_id: p!,
        element_id: e!,
        realise: m.realise,
        realise_non_valide: 0,
        reste: m.reste,
        terminaison: m.realise + m.reste,
      };
    }),
    mois_jours: paires.map(([r, p, e, mois, reel, planifie]) => ({
      ressource_id: r,
      projet_id: p,
      element_id: e,
      mois,
      realise: reel,
      reste: planifie,
    })),
  };
}

/** Coûts fins : administrateur (tous les projets) ou Chef C (P1 seulement). */
function couts(projets: number[], ressources: number[] = [1, 2, 3, 4]): EntreeTableau['couts'] {
  const paires = PAIRES.filter((p) => projets.includes(p[1]) && ressources.includes(p[0]));
  const cles = [...new Set(paires.map((p) => `${p[0]}:${p[1]}:${p[2]}`))].map((c) =>
    c.split(':').map(Number),
  );
  return {
    lignes: paires.map(([r, p, e, mois, reel, planifie]) => ({
      ressource_id: r,
      projet_id: p,
      element_id: e,
      mois,
      realise: reel * TAUX[r]!,
      realise_non_valide: 0,
      reste: planifie * TAUX[r]!,
      cout: (reel + planifie) * TAUX[r]!,
      taux_manquant: false,
    })),
    mesures: cles.map(([r, p, e]) => {
      const ps = paires.filter((x) => x[0] === r && x[2] === e);
      const realise = ps.reduce((s, x) => s + x[4], 0) * TAUX[r!]!;
      const reste = ps.reduce((s, x) => s + x[5], 0) * TAUX[r!]!;
      return {
        ressource_id: r!,
        projet_id: p!,
        element_id: e!,
        realise,
        realise_non_valide: 0,
        reste,
        terminaison: realise + reste,
        taux_manquant: false,
      };
    }),
    taux_du_jour: [1, 2, 3, 4].map((r) => ({
      ressource_id: r,
      montant: TAUX[r]!,
      source: 'propre' as const,
    })),
  };
}

const ADMIN = [1, 2, 3];
const CHEF_C = [1];

function tableau(
  regroupement: Regroupement | 'equipe',
  affichage: Affichage = 'charge',
  options: {
    portee?: number[];
    ressources?: number[];
    equipes?: { id: number; nom: string }[];
  } = {},
): Tableau {
  const ressources = options.ressources ?? [1, 2, 3, 4];
  return construireTableau({
    affichage,
    regroupement: regroupement as Regroupement,
    charge: charge(ressources),
    couts: affichage === 'cout' ? couts(options.portee ?? ADMIN, ressources) : null,
    equipes: options.equipes ?? EQUIPES,
    finances: true,
  });
}

const parCle = (t: Tableau) => new Map(t.lignes.map((l) => [l.cle, l]));
const equipesDe = (t: Tableau) => t.lignes.filter((l) => (l.niveau as string) === 'equipe');
const ligneEquipe = (t: Tableau, nom: string): LigneTableau => {
  const l = equipesDe(t).find((x) => x.libelle === nom);
  expect(l, `ligne d'équipe ${nom}`).toBeDefined();
  return l!;
};
const ligneRessource = (t: Tableau, id: number): LigneTableau =>
  t.lignes.find((l) => l.niveau === 'ressource' && l.ressource_id === id)!;
const valeurs = (l: LigneTableau) => l.mois.map((m) => m.valeur);
const douze = (debut: number[]) => [
  ...debut,
  ...Array.from({ length: 12 - debut.length }, () => 0),
];

describe('« Par équipe » : niveaux, ordre et valeurs en Charge (SPEC §12.7 point 42)', () => {
  it('RGE-1 : équipes alpha, Zeta, « Sans équipe », « Vide » absente ; niveaux, parents, profondeurs ; mois de RGC-1', () => {
    const t = tableau('equipe');
    expect(equipesDe(t).map((l) => l.libelle)).toEqual(['alpha', 'Zeta', 'Sans équipe']);
    expect(t.lignes.some((l) => l.libelle === 'Vide')).toBe(false);
    const c = parCle(t);
    for (const l of t.lignes) {
      if ((l.niveau as string) === 'equipe') {
        expect(l.parent).toBeNull();
        expect(l.profondeur).toBe(0);
      }
      if (l.niveau === 'ressource') {
        expect(c.get(l.parent!)!.niveau as string).toBe('equipe');
        expect(l.profondeur).toBe(1);
      }
      if (l.niveau === 'projet') {
        expect(c.get(l.parent!)!.niveau).toBe('ressource');
        expect(l.profondeur).toBe(2);
      }
      if (l.niveau === 'activite') {
        expect(c.get(l.parent!)!.niveau).toBe('projet');
        expect(l.profondeur).toBe(3);
      }
    }
    // Ressources sous leur équipe, dans l'ordre de « Par ressource ».
    const sous = (nom: string) =>
      t.lignes
        .filter((l) => l.niveau === 'ressource' && l.parent === ligneEquipe(t, nom).cle)
        .map((l) => l.libelle);
    expect(sous('alpha')).toEqual(['Alice', 'Bob']);
    expect(sous('Zeta')).toEqual(['Chloé']);
    expect(sous('Sans équipe')).toEqual(['Dan']);
    // RGC-1 : 01/2027 et 02/2027, autres mois 0.
    expect(valeurs(ligneEquipe(t, 'alpha'))).toEqual(douze([12, 0]));
    expect(valeurs(ligneRessource(t, 1))).toEqual(douze([8, 0]));
    expect(valeurs(ligneRessource(t, 2))).toEqual(douze([4, 0]));
    expect(valeurs(ligneEquipe(t, 'Zeta'))).toEqual(douze([10, 2]));
    expect(valeurs(ligneRessource(t, 3))).toEqual(douze([10, 2]));
    expect(valeurs(ligneEquipe(t, 'Sans équipe'))).toEqual(douze([2, 0]));
    expect(valeurs(ligneRessource(t, 4))).toEqual(douze([2, 0]));
    expect(ligneEquipe(t, 'alpha').mois[0]!.titre).toBe('Charge 12 j, disponible 42 j, écart 30 j');
    expect(ligneEquipe(t, 'alpha').mois[0]!.texte).toBe('12');
    // Projets et activités sous Alice : P1 (1 Analyse), P2 (1 Support).
    const alice = ligneRessource(t, 1);
    const projets = t.lignes.filter((l) => l.parent === alice.cle && l.niveau === 'projet');
    expect(projets.map((l) => l.libelle)).toEqual(['Projet un', 'Projet deux']);
    expect(t.lignes.filter((l) => l.parent === projets[0]!.cle).map((l) => l.libelle)).toEqual([
      '1 Analyse',
    ]);
    expect(t.lignes.find((l) => l.cle === projets[0]!.cle)!.mois[0]!.valeur).toBe(5);
  });

  it('RGE-2 : colonnes sur la ligne d’équipe (RGC-1) ; lignes de ressource, projet, activité identiques à « Par ressource »', () => {
    const t = tableau('equipe');
    const csv = (l: LigneTableau, id: string) => celluleColonne(t, l, id).csv[0];
    const attendus: Record<string, (number | null)[]> = {
      alpha: [522, 510, 12, 2, 10, 12],
      Zeta: [261, 249, 12, 0, 12, 12],
      'Sans équipe': [261, 259, 2, 0, 2, 2],
    };
    const ids = [
      'ressource.disponible',
      'ressource.ecart',
      'mesure.total',
      'mesure.realise',
      'mesure.reste',
      'mesure.terminaison',
    ];
    for (const [nom, v] of Object.entries(attendus)) {
      expect(
        ids.map((id) => csv(ligneEquipe(t, nom), id)),
        nom,
      ).toEqual(v);
    }
    const vides = CATALOGUE.map((c) => c.id).filter((id) => !ids.includes(id));
    expect(vides).toHaveLength(14);
    for (const id of vides) {
      const cel = celluleColonne(t, ligneEquipe(t, 'alpha'), id);
      expect(cel.texte, id).toBe('—');
      expect(cel.csv, id).toEqual([null]);
    }
    // Lignes de ressource, de projet et d'activité : mêmes valeurs que « Par ressource ».
    const r = tableau('ressource');
    const cle = (l: LigneTableau) =>
      `${l.niveau}:${l.ressource_id ?? ''}:${l.projet_id ?? ''}:${l.element_id ?? ''}`;
    const sansEquipe = (tab: Tableau) =>
      tab.lignes.filter((l) => ['ressource', 'projet', 'activite'].includes(l.niveau));
    const ressourceDe = (tab: Tableau, l: LigneTableau): number => {
      let x: LigneTableau | undefined = l;
      const c = parCle(tab);
      while (x && x.niveau !== 'ressource') x = x.parent === null ? undefined : c.get(x.parent);
      return x!.ressource_id!;
    };
    const indexer = (tab: Tableau) =>
      new Map(sansEquipe(tab).map((l) => [`${ressourceDe(tab, l)}/${cle(l)}`, l]));
    const ir = indexer(r);
    const ie = indexer(t);
    expect([...ie.keys()].sort()).toEqual([...ir.keys()].sort());
    for (const [k, le] of ie) {
      const lr = ir.get(k)!;
      expect(le.libelle, k).toBe(lr.libelle);
      expect(le.mois, k).toEqual(lr.mois);
      expect(le.mesure, k).toEqual(lr.mesure);
      for (const id of CATALOGUE.map((c) => c.id)) {
        expect(celluleColonne(t, le, id), `${k} ${id}`).toEqual(celluleColonne(r, lr, id));
      }
    }
  });

  it('RGE-3 : lignes « Disponible » : sous chaque équipe (somme, visible replié), sous chaque ressource (équipe dépliée) ; aucune en Coût ni Réalisé / Reste', () => {
    const t = tableau('equipe');
    const alpha = ligneEquipe(t, 'alpha');
    const i = t.lignes.indexOf(alpha);
    const dispoAlpha = t.lignes[i + 1]!;
    expect(dispoAlpha.niveau).toBe('disponible');
    expect(dispoAlpha.libelle).toBe('Disponible');
    expect(valeurs(dispoAlpha)).toEqual([42, 40, 46, 44, 42, 44, 44, 44, 44, 42, 44, 46]);
    const replie = lignesVisibles(t, new Set());
    expect(replie.map((l) => l.libelle)).toEqual([
      'alpha',
      'Disponible',
      'Zeta',
      'Disponible',
      'Sans équipe',
      'Disponible',
    ]);
    const deplie = lignesVisibles(t, new Set([alpha.cle]));
    expect(deplie.map((l) => l.libelle)).toEqual([
      'alpha',
      'Disponible',
      'Alice',
      'Disponible',
      'Bob',
      'Disponible',
      'Zeta',
      'Disponible',
      'Sans équipe',
      'Disponible',
    ]);
    const alice = ligneRessource(t, 1);
    const dispoAlice = t.lignes[t.lignes.indexOf(alice) + 1]!;
    expect(dispoAlice.niveau).toBe('disponible');
    expect(valeurs(dispoAlice)).toEqual(DISPO);
    for (const a of ['cout', 'realise-reste'] as const) {
      expect(
        tableau('equipe', a).lignes.filter((l) => l.niveau === 'disponible'),
        a,
      ).toEqual([]);
    }
  });
});

describe('« Par équipe » : Coût et Réalisé / Reste (SPEC §12.7 point 42 d, e)', () => {
  it('RGE-4-r1 : Coût : administrateur (RGC-2) ; Chef C (RGC-3) : alpha seule ; lignes de ressource identiques à « Par ressource »', () => {
    const t = tableau('equipe', 'cout');
    expect(equipesDe(t).map((l) => l.libelle)).toEqual(['alpha', 'Zeta', 'Sans équipe']);
    expect(
      ligneEquipe(t, 'alpha')
        .mois.slice(0, 2)
        .map((m) => m.texte),
    ).toEqual([e0(5600), e0(0)]);
    expect(ligneRessource(t, 1).mois[0]!.texte).toBe(e0(4000));
    expect(ligneRessource(t, 2).mois[0]!.texte).toBe(e0(1600));
    expect(
      ligneEquipe(t, 'Zeta')
        .mois.slice(0, 2)
        .map((m) => m.texte),
    ).toEqual([e0(6000), e0(1200)]);
    expect(
      ligneEquipe(t, 'Sans équipe')
        .mois.slice(0, 2)
        .map((m) => m.texte),
    ).toEqual([e0(600), e0(0)]);
    const total = (nom: string) => celluleColonne(t, ligneEquipe(t, nom), 'mesure.total').texte;
    expect([total('alpha'), total('Zeta'), total('Sans équipe')]).toEqual([
      e0(5600),
      e0(7200),
      e0(600),
    ]);

    const c = tableau('equipe', 'cout', { portee: CHEF_C });
    expect(equipesDe(c).map((l) => l.libelle)).toEqual(['alpha']);
    expect(ligneEquipe(c, 'alpha').mois[0]!.texte).toBe(e0(4100));
    expect(ligneRessource(c, 1).mois[0]!.texte).toBe(e0(2500));
    expect(ligneRessource(c, 2).mois[0]!.texte).toBe(e0(1600));
    expect(c.lignes.some((l) => l.ressource_id === 3 || l.ressource_id === 4)).toBe(false);
    const r = tableau('ressource', 'cout', { portee: CHEF_C });
    const rr = r.lignes.filter((l) => l.niveau === 'ressource');
    const re = c.lignes.filter((l) => l.niveau === 'ressource');
    expect(re.map((l) => [l.libelle, l.mois, l.mesure])).toEqual(
      rr.map((l) => [l.libelle, l.mois, l.mesure]),
    );
  });

  it('RGE-5 : Réalisé / Reste : cases de RGC-4 sur les lignes d’équipe', () => {
    const t = tableau('equipe', 'realise-reste');
    const cases = (nom: string, k: number) => {
      const l = ligneEquipe(t, nom);
      return [l.mois[k]!.texte, l.moisReste![k]!.texte];
    };
    expect(cases('alpha', 0)).toEqual(['2', '10']);
    expect(cases('Zeta', 0)).toEqual(['', '10']);
    expect(cases('Sans équipe', 0)).toEqual(['', '2']);
    expect(cases('Zeta', 1)).toEqual(['', '2']);
  });

  it('RGE-6 : aucune ligne « Total » ; somme des lignes d’équipe = somme des lignes de ressource de « Par ressource »', () => {
    const cas: [Affichage, number[]][] = [
      ['charge', ADMIN],
      ['cout', ADMIN],
      ['cout', CHEF_C],
      ['realise-reste', ADMIN],
    ];
    for (const [a, portee] of cas) {
      const e = tableau('equipe', a, { portee });
      const r = tableau('ressource', a, { portee });
      expect(e.total, a).toBeNull();
      expect(r.total, a).toBeNull();
      const somme = (ls: LigneTableau[], reste = false) =>
        MOIS.map((_, k) =>
          ls.reduce(
            (s, l) => s + Math.round((reste ? l.moisReste![k]!.valeur : l.mois[k]!.valeur) * 100),
            0,
          ),
        );
      const lr = r.lignes.filter((l) => l.niveau === 'ressource');
      expect(somme(equipesDe(e)), `${a} ${portee.join()}`).toEqual(somme(lr));
      if (a === 'realise-reste') expect(somme(equipesDe(e), true)).toEqual(somme(lr, true));
    }
  });
});

describe('« Par équipe » : filtre, replis, export (SPEC §12.7 point 42 b, h, i, k)', () => {
  it('RGE-7 : une seule équipe filtrée → un groupe ; sans équipe → « Sans équipe » seul ; équipe inconnue → « Équipe <id> »', () => {
    expect(
      equipesDe(tableau('equipe', 'charge', { ressources: [3] })).map((l) => l.libelle),
    ).toEqual(['Zeta']);
    expect(
      equipesDe(tableau('equipe', 'charge', { ressources: [4] })).map((l) => l.libelle),
    ).toEqual(['Sans équipe']);
    const inconnue = tableau('equipe', 'charge', { equipes: [{ id: 10, nom: 'alpha' }] });
    expect(equipesDe(inconnue).map((l) => l.libelle)).toEqual([
      'alpha',
      'Équipe 20',
      'Sans équipe',
    ]);
  });

  it('RGE-8 : « Tout déplier » couvre équipes, ressources et projets ; colonnes par défaut vides', () => {
    const t = tableau('equipe');
    const c = parCle(t);
    const cles = clesDepliables(t);
    expect(cles).toHaveLength(12);
    expect(new Set(cles.map((k) => c.get(k)!.niveau as string))).toEqual(
      new Set(['equipe', 'ressource', 'projet']),
    );
    expect(lignesVisibles(t, new Set(cles))).toHaveLength(t.lignes.length);
    expect((COLONNES_DEFAUT as Record<string, string[]>).equipe).toEqual([]);
  });

  it('RGE-9 : fichiers de RGC-5 (Charge, administrateur) et RGC-6 (Coût, Chef C), à l’octet', () => {
    const fichier = (lignes: string[]) => `﻿${lignes.join('\r\n')}\r\n`;
    const entete =
      'Équipe;Ressource;Projet;Activité;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027';
    const charge = lignesExport(tableau('equipe'), []);
    expect(produireCsv(charge.entetes, charge.lignes)).toBe(
      fichier([
        entete,
        'alpha;;;;12;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Disponible;;;42;40;46;44;42;44;44;44;44;42;44;46',
        'alpha;Écart;;;30;40;46;44;42;44;44;44;44;42;44;46',
        'alpha;Alice;;;8;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Alice;Écart;;13;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Alice;P1 · Projet un;;5;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;1 Analyse;5;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P2 · Projet deux;;3;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P2 · Projet deux;1 Support;3;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;;;4;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Bob;Écart;;17;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Bob;P1 · Projet un;;4;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;2 Développement;4;0;0;0;0;0;0;0;0;0;0;0',
        'Zeta;;;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Disponible;;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Écart;;;11;18;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Chloé;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;Écart;;11;18;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;P3 · Projet trois;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Chloé;P3 · Projet trois;1 Étude;10;2;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;;;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Disponible;;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Écart;;;19;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Dan;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;Écart;;19;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;P2 · Projet deux;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Dan;P2 · Projet deux;2 Recette;2;0;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
    const cout = lignesExport(tableau('equipe', 'cout', { portee: CHEF_C }), []);
    expect(produireCsv(cout.entetes, cout.lignes)).toBe(
      fichier([
        entete,
        'alpha;;;;4100;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;;;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;1 Analyse;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;;;1600;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;;1600;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;2 Développement;1600;0;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
  });
});
