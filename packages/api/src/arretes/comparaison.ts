/**
 * Bilan comparé à la situation en direct (SPEC §12.7 points 52 à 55, D-522). Le direct est lu comme un bilan le serait
 * aujourd'hui (`lireLignesBilan`) : mêmes règles, mêmes arrondis des deux côtés. Lecture seule.
 */
import { symboleMonnaie, LIBELLES_DEFAUT, type Libelles } from '@planersource/engine';
import { lireArbreWbs } from '../charge/donnees.js';
import {
  comparer3,
  construireComparaison,
  type LectureComparaison,
  type LigneComparaison,
  type MesuresComparees,
} from '../charge/comparaison.js';
import { comparer, comparerWbs } from '../charge/tableau.js';
import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { projetsAMontants } from '../droits/montants.js';
import { litTout } from '../droits/roles.js';
import type { Champ } from '../export/csv.js';
import { TEXTES_FR, type Textes } from '../langue/textes.js';
import type { Acteur } from '../planning/projets.js';
import { chargerVisible } from './lecture.js';
import { lireLignesBilan } from './photo.js';

/** Une ligne du mois, du bilan ou du direct. */
interface LigneMois {
  ressource_id: number;
  projet_id: number;
  element_id: number;
  realise: number;
  reste: number;
  realise_cout: number;
  reste_cout: number;
  taux_manquant: boolean;
}

const centi = (n: number): number => Math.round(n * 100);
const cle = (l: { projet_id: number; element_id: number; ressource_id: number }): string =>
  `${l.projet_id}:${l.element_id}:${l.ressource_id}`;

const RIEN: MesuresComparees = {
  realise: 0,
  reste: 0,
  terminaison: 0,
  realise_cout: 0,
  reste_cout: 0,
  terminaison_cout: 0,
  taux_manquant: false,
};

/** Mesures de chaque paire sur toute la vie : somme de ses mois. */
function parPaire(lignes: LigneMois[]): Map<string, MesuresComparees> {
  const sommes = new Map<
    string,
    { realise: number; reste: number; realiseCout: number; resteCout: number; manquant: boolean }
  >();
  for (const l of lignes) {
    let s = sommes.get(cle(l));
    if (!s) {
      s = { realise: 0, reste: 0, realiseCout: 0, resteCout: 0, manquant: false };
      sommes.set(cle(l), s);
    }
    s.realise += centi(l.realise);
    s.reste += centi(l.reste);
    s.realiseCout += centi(l.realise_cout);
    s.resteCout += centi(l.reste_cout);
    s.manquant ||= l.taux_manquant;
  }
  return new Map(
    [...sommes].map(([k, s]) => [
      k,
      {
        realise: s.realise / 100,
        reste: s.reste / 100,
        terminaison: (s.realise + s.reste) / 100,
        realise_cout: s.realiseCout / 100,
        reste_cout: s.resteCout / 100,
        terminaison_cout: (s.realiseCout + s.resteCout) / 100,
        taux_manquant: s.manquant,
      },
    ]),
  );
}

/** `GET /api/arretes/:id/comparaison` ; null : 404 (bilan inconnu ou aucun projet lisible au sens du point 53). */
export async function comparerArrete(
  db: Db,
  acteur: Acteur,
  id: number,
  { aujourdhui, monnaie }: { aujourdhui: string; monnaie: string },
): Promise<LectureComparaison | null> {
  const c = await chargerVisible(db, acteur, id);
  if (!c) return null;
  // point 53 : projets du bilan dont l'utilisateur voit encore les montants
  const permis = await projetsAMontants(db, acteur);
  const projets = c.projets.filter((p) => litTout(acteur.role) || permis.has(p.projet_id));
  if (projets.length === 0) return null;
  const portee = new Set(projets.map((p) => p.projet_id));
  const vivants = [...portee].filter((p) => permis.has(p));

  const lignesBilan = c.lignes.filter((l) => portee.has(l.projet_id));
  const { lignes: lignesDirect } = await lireLignesBilan(db, vivants, aujourdhui);
  const bilan = parPaire(lignesBilan);
  const direct = parPaire(lignesDirect);
  const lignes = new Map<string, LigneComparaison>();
  for (const l of [...lignesBilan, ...lignesDirect]) {
    const k = cle(l);
    if (lignes.has(k)) continue;
    lignes.set(k, {
      projet_id: l.projet_id,
      element_id: l.element_id,
      ressource_id: l.ressource_id,
      bilan: bilan.get(k) ?? RIEN,
      direct: direct.get(k) ?? RIEN,
    });
  }

  // Noms : ceux du direct, sinon ceux du bilan.
  const { rows: projetsVivants } = await db.query<{ id: number; code: string; nom: string }>(
    'SELECT id, code, nom FROM projet WHERE id = ANY($1::int[])',
    [vivants],
  );
  const vivant = new Map(projetsVivants.map((p) => [p.id, p]));
  const utiles = new Set([...lignes.values()].map((l) => l.projet_id));
  const projetsLus = projets
    .filter((p) => utiles.has(p.projet_id))
    .map((p) => {
      const v = vivant.get(p.projet_id) ?? p;
      return { projet_id: p.projet_id, code: v.code, nom: v.nom };
    })
    .sort((a, b) => comparer(a.code, b.code) || a.projet_id - b.projet_id);
  const rang = new Map(projetsLus.map((p, i) => [p.projet_id, i]));

  const cleActivite = (projet: number, element: number): string => `${projet}:${element}`;
  const nomsActivites = new Map(
    [...c.activites, ...(await lireArbreWbs(db, vivants))].map((a) => [
      cleActivite(a.projet_id, a.element_id),
      { element_id: a.element_id, projet_id: a.projet_id, wbs: a.wbs, nom: a.nom },
    ]),
  );
  const activites = [
    ...new Set([...lignes.values()].map((l) => cleActivite(l.projet_id, l.element_id))),
  ]
    .map((k) => nomsActivites.get(k)!)
    .sort(
      (a, b) =>
        rang.get(a.projet_id)! - rang.get(b.projet_id)! ||
        comparerWbs(a.wbs, b.wbs) ||
        a.element_id - b.element_id,
    );

  const ids = [...new Set([...lignes.values()].map((l) => l.ressource_id))];
  const { rows: personnes } = await db.query<{ ressource_id: number; nom: string; actif: boolean }>(
    `SELECT u.id AS ressource_id, ${nomAffiche('u')} AS nom, u.actif FROM utilisateur u WHERE u.id = ANY($1::int[])`,
    [ids],
  );
  const connues = new Map([
    ...c.ressources.map((r) => [r.ressource_id, r] as const),
    ...personnes.map((r) => [r.ressource_id, r] as const),
  ]);
  const ressources = ids
    .map((r) => connues.get(r)!)
    .map(({ ressource_id, nom, actif }) => ({ ressource_id, nom, actif }))
    .sort((a, b) => comparer(a.nom, b.nom) || a.ressource_id - b.ressource_id);

  return {
    arrete: c.resume,
    date_lecture: aujourdhui,
    monnaie: c.monnaie,
    monnaie_directe: monnaie,
    projets: projetsLus,
    activites,
    ressources,
    lignes: [...lignes.values()],
  };
}

/** Export de la comparaison (point 55) : une ligne par paire, dans l'ordre de l'écran. */
export function tableauExport(
  c: LectureComparaison,
  libelles: Libelles = LIBELLES_DEFAUT,
  textes: Textes = TEXTES_FR,
): { entetes: string[]; lignes: Champ[][] } {
  const { t } = textes;
  const mesures = [libelles.realise, libelles.reste, libelles.terminaison];
  const entete = (unite: string): string[] =>
    mesures.flatMap((m) => [
      `${m}, ${t('bilan')} (${unite})`,
      `${m}, ${t('direct')} (${unite})`,
      `${m}, ${t('écart')} (${unite})`,
    ]);
  const memeMonnaie = c.monnaie === c.monnaie_directe;
  const paires = new Map(
    c.lignes.map((l) => [`p${l.projet_id}a${l.element_id}r${l.ressource_id}`, l]),
  );
  let projet = '';
  let activite = '';
  const lignes: Champ[][] = [];
  for (const l of construireComparaison(c, { cout: false, modifiees: false }, textes).lignes) {
    if (l.niveau === 'projet') projet = l.libelle;
    else if (l.niveau === 'activite') activite = l.libelle;
    else {
      const montants = comparer3([paires.get(l.cle)!], true);
      const valeurs = (x: typeof montants): Champ[] =>
        x.flatMap((v) => [v.bilan, v.direct, v.ecart]);
      lignes.push([
        projet,
        activite,
        l.libelle,
        ...valeurs(l.mesures),
        ...(memeMonnaie ? valeurs(montants) : Array.from({ length: 9 }, () => null)),
        t(l.taux_manquant ? 'oui' : 'non'),
      ]);
    }
  }
  return {
    entetes: [
      t('Projet'),
      t('Activité'),
      t('Ressource'),
      ...entete(textes.langue === 'fr' ? 'j' : 'd'),
      ...entete(symboleMonnaie(c.monnaie, textes.langue)),
      t('Taux manquant'),
    ],
    lignes,
  };
}
