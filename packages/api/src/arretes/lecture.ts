/**
 * Lecture, liste, suppression et export d'un arrêté (SPEC §12.7 point 12, D-341). Les droits de lecture s'appliquent
 * ici seulement : administrateur, toutes les lignes ; chef de projet, toutes celles de ses arrêtés, et dans ceux
 * d'autrui les seules lignes des projets où il a `peut_ecrire` à la lecture (projet supprimé : invisible pour lui).
 */
import type { Db } from '../db/erreurs.js';
import { LIBELLES_DEFAUT, symboleMonnaie, type Libelles } from '@planersource/engine';
import type { LectureArrete, ResumeArrete } from '../charge/arrete-entrees.js';
import { libelleColonne, type VenteBranche } from '../charge/tableau.js';
import { nomDans, TEXTES_FR, type Textes } from '../langue/textes.js';
import { formaterMois, type Champ } from '../export/csv.js';
import { MAX_ID } from '../planning/identifiant.js';
import { listerMois, type FiltreEquipe } from '../planning/plan-de-charge.js';
import type { Acteur } from '../planning/projets.js';
import { projetsAMontants } from '../droits/montants.js';
import { litTout } from '../droits/roles.js';

type Ligne = LectureArrete['lignes'][number];
type Ressource = LectureArrete['ressources'][number];
type Projet = LectureArrete['projets'][number];
type Activite = LectureArrete['activites'][number];

const nombre = (t: string): number => Number(t);
const centi = (n: number): number => Math.round(n * 100);
const somme = (valeurs: number[]): number => valeurs.reduce((s, v) => s + centi(v), 0) / 100;

const comparer = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};
function comparerWbs(x: string, y: string): number {
  const a = x.split('.').map(Number);
  const b = y.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

interface LigneResume {
  id: number;
  nom: string;
  date_arrete: string;
  cree_le: Date;
  auteur_id: number;
  auteur_nom: string;
}
const resumeDe = (r: LigneResume): ResumeArrete => ({
  id: r.id,
  nom: r.nom,
  date_arrete: r.date_arrete,
  cree_le: r.cree_le.toISOString(),
  auteur: { id: r.auteur_id, nom: r.auteur_nom },
});
const COLONNES_RESUME = 'id, nom, date_arrete::text AS date_arrete, cree_le, auteur_id, auteur_nom';

/** Liste (point 12) : A décroissante, puis `cree_le`, puis identifiant décroissants. */
export async function listerArretes(db: Db, acteur: Acteur): Promise<ResumeArrete[]> {
  const ordre = 'ORDER BY date_arrete DESC, cree_le DESC, id DESC';
  if (litTout(acteur.role)) {
    const { rows } = await db.query<LigneResume>(`SELECT ${COLONNES_RESUME} FROM arrete ${ordre}`);
    return rows.map(resumeDe);
  }
  const ecrits = [...(await projetsAMontants(db, acteur))];
  const { rows } = await db.query<LigneResume>(
    `SELECT ${COLONNES_RESUME} FROM arrete a
      WHERE a.auteur_id = $1
         OR EXISTS (SELECT 1 FROM arrete_ligne l WHERE l.arrete_id = a.id AND l.projet_id = ANY($2::int[]))
      ${ordre}`,
    [acteur.id, ecrits],
  );
  return rows.map(resumeDe);
}

/** Suppression : vrai si l'arrêté existait. Le contenu part par cascade. */
export async function supprimerArrete(db: Db, id: number): Promise<boolean> {
  const { rowCount } = await db.query('DELETE FROM arrete WHERE id = $1', [id]);
  return (rowCount ?? 0) > 0;
}

export interface Contenu {
  resume: ResumeArrete;
  ressources: Ressource[];
  projets: Projet[];
  activites: Activite[];
  disponibles: LectureArrete['disponibles'];
  /** Lignes visibles, toute la vie. */
  lignes: Ligne[];
  /** Monnaie du bilan (écrite à l'enregistrement, D-376). */
  monnaie: string;
}

/**
 * Vente des activités vendues et détaillées (SPEC §3 « Vente d'une activité détaillée » point 3) : la photo ne garde
 * pas la hiérarchie, le numéro WBS la donne (1.2.3 est sous 1.2).
 */
function avecVentesBranches(activites: Activite[], lignes: Ligne[]): Activite[] {
  const place = (projet: number, wbs: string): string => `${projet}:${wbs}`;
  const vendues = new Map(
    activites
      .filter((a) => a.charge_vendue !== null)
      .map((a) => [place(a.projet_id, a.wbs), a] as const),
  );
  /** Activité vendue de la branche : elle-même ou la plus proche au-dessus. */
  const porteuse = (a: Activite): Activite | undefined => {
    const rangs = a.wbs.split('.');
    for (let n = rangs.length; n > 0; n -= 1) {
      const v = vendues.get(place(a.projet_id, rangs.slice(0, n).join('.')));
      if (v) return v;
    }
    return undefined;
  };
  const parActivite = new Map<number, number>();
  for (const l of lignes) {
    parActivite.set(l.element_id, (parActivite.get(l.element_id) ?? 0) + centi(l.charge));
  }
  const branches = new Map<number, Activite[]>();
  for (const a of activites) {
    const v = porteuse(a);
    if (v) branches.set(v.element_id, [...(branches.get(v.element_id) ?? []), a]);
  }
  const ventes = new Map<number, VenteBranche>();
  for (const [id, branche] of branches) {
    if (branche.length === 1) continue;
    const vente = {
      element_id: id,
      charge_vendue: branche.find((a) => a.element_id === id)!.charge_vendue!,
      terminaison: branche.reduce((s, a) => s + (parActivite.get(a.element_id) ?? 0), 0) / 100,
    };
    for (const a of branche) ventes.set(a.element_id, vente);
  }
  return activites.map((a) => {
    const vente = ventes.get(a.element_id);
    return vente ? { ...a, vente_branche: vente } : a;
  });
}

/** Contenu visible de l'arrêté ; null si inconnu ou sans aucune ligne visible (404). */
export async function chargerVisible(db: Db, acteur: Acteur, id: number): Promise<Contenu | null> {
  const { rows } = await db.query<LigneResume & { monnaie: string }>(
    `SELECT ${COLONNES_RESUME}, monnaie::text AS monnaie FROM arrete WHERE id = $1`,
    [id],
  );
  if (rows.length === 0) return null;
  const resume = resumeDe(rows[0]!);
  const toutes = rows[0]!.auteur_id === acteur.id || litTout(acteur.role);
  const ecrits = toutes ? null : await projetsAMontants(db, acteur);

  const { rows: l } = await db.query<{
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    realise: string;
    realise_non_valide: string;
    reste: string;
    realise_cout: string;
    realise_non_valide_cout: string;
    reste_cout: string;
    cout: string;
    taux_manquant: boolean;
  }>(
    `SELECT ressource_id, projet_id, element_id, to_char(mois, 'YYYY-MM') AS mois, realise::text,
            realise_non_valide::text, reste::text, realise_cout::text, realise_non_valide_cout::text,
            reste_cout::text, cout::text, taux_manquant
       FROM arrete_ligne WHERE arrete_id = $1`,
    [id],
  );
  const lignes: Ligne[] = l
    .filter((x) => ecrits === null || ecrits.has(x.projet_id))
    .map((x) => ({
      ressource_id: x.ressource_id,
      projet_id: x.projet_id,
      element_id: x.element_id,
      mois: x.mois,
      realise: nombre(x.realise),
      realise_non_valide: nombre(x.realise_non_valide),
      reste: nombre(x.reste),
      charge: somme([nombre(x.realise), nombre(x.reste)]),
      realise_cout: nombre(x.realise_cout),
      realise_non_valide_cout: nombre(x.realise_non_valide_cout),
      reste_cout: nombre(x.reste_cout),
      cout: nombre(x.cout),
      taux_manquant: x.taux_manquant,
    }));
  if (lignes.length === 0) return null;

  const { rows: rr } = await db.query<Omit<Ressource, 'taux'> & { taux: string | null }>(
    `SELECT ressource_id, nom, actif, equipe_id, equipe_nom, taux::text, taux_source
       FROM arrete_ressource WHERE arrete_id = $1`,
    [id],
  );
  const { rows: pp } = await db.query<
    Omit<Projet, 'debut_planifie' | 'fin_planifiee'> & {
      debut_planifie: string | null;
      fin_planifiee: string | null;
    }
  >(
    `SELECT projet_id, parent_id, code, nom, otp_effectif, chef, debut_planifie::text AS debut_planifie,
            fin_planifiee::text AS fin_planifiee, clos, non_recalcule
       FROM arrete_projet WHERE arrete_id = $1`,
    [id],
  );
  const { rows: aa } = await db.query<
    Omit<Activite, 'charge_vendue'> & { charge_vendue: string | null }
  >(
    `SELECT element_id, projet_id, wbs, nom, otp_effectif, debut_planifie::text AS debut_planifie,
            fin_planifiee::text AS fin_planifiee, charge_vendue::text
       FROM arrete_activite WHERE arrete_id = $1`,
    [id],
  );
  const { rows: dd } = await db.query<{ ressource_id: number; mois: string; disponible: string }>(
    `SELECT ressource_id, to_char(mois, 'YYYY-MM') AS mois, disponible::text
       FROM arrete_disponible WHERE arrete_id = $1 ORDER BY ressource_id, mois`,
    [id],
  );
  return {
    resume,
    ressources: rr
      .map((r) => ({ ...r, taux: r.taux === null ? null : nombre(r.taux) }))
      .sort((a, b) => comparer(a.nom, b.nom) || a.ressource_id - b.ressource_id),
    projets: pp.sort((a, b) => comparer(a.code, b.code) || a.projet_id - b.projet_id),
    activites: avecVentesBranches(
      aa.map((a) => ({
        ...a,
        charge_vendue: a.charge_vendue === null ? null : nombre(a.charge_vendue),
      })),
      lignes,
    ),
    disponibles: dd.map((d) => ({ ...d, disponible: nombre(d.disponible) })),
    lignes,
    monnaie: rows[0]!.monnaie,
  };
}

/**
 * `GET /api/arretes/:id` : `n` mois (12 par défaut, §12.7 point 30) à partir de `debut`, filtre d'équipe sur la copie ;
 * `disponibles` ne porte que les mois figés de la période ; null : 404.
 */
export async function lireArrete(
  db: Db,
  acteur: Acteur,
  id: number,
  { debut, filtre, n = 12 }: { debut: string; filtre: FiltreEquipe; n?: number },
): Promise<LectureArrete | null> {
  const c = await chargerVisible(db, acteur, id);
  if (!c) return null;
  const mois = listerMois(debut, n);
  const dansMois = new Set(mois);
  const retenue = (r: Ressource): boolean =>
    filtre.genre === 'toutes' ||
    (filtre.genre === 'aucune'
      ? r.equipe_id === null
      : filtre.id <= MAX_ID && r.equipe_id === filtre.id);
  const ressourcesOk = new Set(c.ressources.filter(retenue).map((r) => r.ressource_id));
  const lignes = c.lignes
    .filter((l) => dansMois.has(l.mois) && ressourcesOk.has(l.ressource_id))
    .sort(
      (a, b) =>
        a.projet_id - b.projet_id ||
        a.element_id - b.element_id ||
        a.ressource_id - b.ressource_id ||
        (a.mois < b.mois ? -1 : a.mois > b.mois ? 1 : 0),
    );
  const paires = new Set(lignes.map((l) => `${l.ressource_id}:${l.element_id}`));
  const vie = new Map<string, Ligne[]>();
  for (const l of c.lignes) {
    const k = `${l.ressource_id}:${l.element_id}`;
    if (paires.has(k)) vie.set(k, [...(vie.get(k) ?? []), l]);
  }
  const mesures = [...vie.entries()]
    .map(([, ls]) => {
      const p = ls[0]!;
      const realise = somme(ls.map((l) => l.realise));
      const reste = somme(ls.map((l) => l.reste));
      const realiseCout = somme(ls.map((l) => l.realise_cout));
      const resteCout = somme(ls.map((l) => l.reste_cout));
      return {
        ressource_id: p.ressource_id,
        projet_id: p.projet_id,
        element_id: p.element_id,
        realise,
        realise_non_valide: somme(ls.map((l) => l.realise_non_valide)),
        reste,
        terminaison: somme([realise, reste]),
        realise_cout: realiseCout,
        realise_non_valide_cout: somme(ls.map((l) => l.realise_non_valide_cout)),
        reste_cout: resteCout,
        terminaison_cout: somme([realiseCout, resteCout]),
        taux_manquant: ls.some((l) => l.taux_manquant),
      };
    })
    .sort((a, b) => a.element_id - b.element_id || a.ressource_id - b.ressource_id);
  const idsR = new Set(lignes.map((l) => l.ressource_id));
  const idsP = new Set(lignes.map((l) => l.projet_id));
  const idsA = new Set(lignes.map((l) => l.element_id));
  const projets = c.projets.filter((p) => idsP.has(p.projet_id));
  const rang = new Map(projets.map((p, i) => [p.projet_id, i]));
  return {
    arrete: c.resume,
    mois,
    ressources: c.ressources.filter((r) => idsR.has(r.ressource_id)),
    projets,
    activites: c.activites
      .filter((a) => idsA.has(a.element_id))
      .sort(
        (a, b) =>
          (rang.get(a.projet_id) ?? 0) - (rang.get(b.projet_id) ?? 0) ||
          comparerWbs(a.wbs, b.wbs) ||
          a.element_id - b.element_id,
      ),
    disponibles: c.disponibles.filter((d) => idsR.has(d.ressource_id) && dansMois.has(d.mois)),
    lignes,
    mesures,
    monnaie: c.monnaie,
  };
}

/** Export de l'arrêté (point 12) : contenu entier visible, toute la vie ; null : 404. */
export async function exporterArrete(
  db: Db,
  acteur: Acteur,
  id: number,
  libelles: Libelles = LIBELLES_DEFAUT,
  textes: Textes = TEXTES_FR,
): Promise<{ date: string; entetes: string[]; lignes: Champ[][] } | null> {
  const c = await chargerVisible(db, acteur, id);
  if (!c) return null;
  const projets = new Map(c.projets.map((p) => [p.projet_id, p]));
  const activites = new Map(c.activites.map((a) => [a.element_id, a]));
  const ressources = new Map(c.ressources.map((r) => [r.ressource_id, r]));
  const terminaison = new Map<number, number>();
  for (const l of c.lignes) {
    terminaison.set(
      l.element_id,
      (centi(terminaison.get(l.element_id) ?? 0) + centi(l.charge)) / 100,
    );
  }
  const tri = [...c.lignes].sort((a, b) => {
    const pa = projets.get(a.projet_id)!;
    const pb = projets.get(b.projet_id)!;
    return (
      comparer(pa.code, pb.code) ||
      a.projet_id - b.projet_id ||
      comparerWbs(activites.get(a.element_id)!.wbs, activites.get(b.element_id)!.wbs) ||
      a.element_id - b.element_id ||
      comparer(ressources.get(a.ressource_id)!.nom, ressources.get(b.ressource_id)!.nom) ||
      a.ressource_id - b.ressource_id ||
      (a.mois < b.mois ? -1 : a.mois > b.mois ? 1 : 0)
    );
  });
  const oui = (b: boolean): string => textes.t(b ? 'oui' : 'non');
  // En-têtes : symbole de la monnaie du bilan (EUR : fichier identique à l'octet).
  const symbole = symboleMonnaie(c.monnaie, textes.langue);
  const lignes: Champ[][] = tri.map((l) => {
    const p = projets.get(l.projet_id)!;
    const a = activites.get(l.element_id)!;
    // D-523 : dans une branche vendue, vendu et terminaison de toute la branche
    const vendu = a.vente_branche?.charge_vendue ?? a.charge_vendue;
    const fin = a.vente_branche?.terminaison ?? terminaison.get(l.element_id) ?? 0;
    return [
      `${p.code} · ${p.nom}`,
      p.otp_effectif,
      `${a.wbs} ${a.nom}`,
      nomDans(ressources.get(l.ressource_id)!.nom, textes),
      formaterMois(l.mois),
      l.realise,
      l.reste,
      l.charge,
      l.realise_cout,
      l.reste_cout,
      somme([l.realise_cout, l.reste_cout]),
      vendu,
      vendu === null ? null : (centi(vendu) - centi(fin)) / 100,
      oui(l.taux_manquant),
      oui(p.non_recalcule),
    ];
  });
  const { t } = textes;
  const j = textes.langue === 'fr' ? 'j' : 'd';
  return {
    date: c.resume.date_arrete,
    entetes: [
      t('Projet'),
      libelles.code_imputation,
      t('Activité'),
      t('Ressource'),
      t('Mois'),
      `${libelles.realise} (${j})`,
      `${libelles.reste} (${j})`,
      `${libelles.terminaison} (${j})`,
      `${libelles.realise} (${symbole})`,
      `${libelles.reste} (${symbole})`,
      `${libelles.terminaison} (${symbole})`,
      t('Vendu (j)'),
      libelleColonne('mesure.ecart_terminaison', 12, libelles, textes),
      t('Taux manquant'),
      t('Planning non recalculé'),
    ],
    lignes,
  };
}
