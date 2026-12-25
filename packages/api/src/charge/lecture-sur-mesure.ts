/**
 * Pilotage sur mesure (SPEC §12.8, D-508) : lecture en base des charges et de leurs libellés. Les personnes ne servent
 * qu'au calcul : aucun nom ni identifiant de personne n'en sort.
 */
import { estChef } from '../auth/user.js';
import type { Db } from '../db/erreurs.js';
import { lireArbreWbs } from '../planning/arbre-wbs.js';
import { MAX_ID } from '../planning/identifiant.js';
import { lireOtpActivitesProjets } from '../planning/otp.js';
import { projetsVisibles, type Acteur } from '../planning/projets.js';
import { decouperJalons, lireJalonsProjets, type Intervalle } from './jalons-sur-mesure.js';
import {
  exerciceDe,
  litNiveaux,
  litSituation,
  parJalons,
  type Activite,
  type Definition,
  type Fait,
  type Referentiel,
} from './sur-mesure.js';

const deux = (n: number): string => String(n).padStart(2, '0');

/** Premier jour compris et premier jour exclu de la période (null : sans borne). */
export function bornes(
  d: Definition,
  lecture: string,
  exerciceDebut: number,
): { du: string | null; avant: string | null } {
  if (d.periode === 'exercice') {
    const a = exerciceDe(lecture.slice(0, 7), exerciceDebut);
    const mois = deux(exerciceDebut);
    return { du: `${a}-${mois}-01`, avant: `${a + 1}-${mois}-01` };
  }
  const suivant = (m: string): string => {
    const n = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
    return `${Math.floor(n / 12)}-${deux((n % 12) + 1)}-01`;
  };
  return {
    du: d.debut === undefined ? null : `${d.debut}-01`,
    avant: d.fin === undefined ? null : suivant(d.fin),
  };
}

/** Imputé jusqu'à J, ou imputé après J et planifié (point 2), par activité, équipe, mois, situation (point 13) et jalon (point 14). */
const sqlFaits = (d: Definition): string => {
  // Jointures par jour seulement si le tableau en a besoin ; ni les périodes d'une personne ni les intervalles d'un
  // projet ne se chevauchent : une charge n'est jamais comptée deux fois.
  const situation = litSituation(d);
  const jalon = parJalons(d.colonnes);
  const periode = '($2::date IS NULL OR c.jour >= $2) AND ($3::date IS NULL OR c.jour < $3)';
  const cumul = (table: string, condition: string): string =>
    `SELECT c.assignation_id, date_trunc('month', c.jour) AS mois,
            ${situation ? 'z.statut, z.poste, z.site' : 'NULL AS statut, NULL AS poste, NULL AS site'},
            ${jalon ? 'j.cle' : 'NULL'} AS jalon, sum(c.charge) AS charge
       FROM ${table} c
       ${situation || jalon ? 'JOIN assignation sa ON sa.id = c.assignation_id' : ''}
       ${
         situation
           ? `LEFT JOIN situation z ON z.utilisateur_id = sa.ressource_id AND c.jour >= z.debut
                                   AND (z.fin IS NULL OR c.jour <= z.fin)`
           : ''
       }
       ${
         jalon
           ? `LEFT JOIN unnest($6::int[], $7::date[], $8::date[], $9::text[]) AS j (projet_id, apres, jusqua, cle)
                ON j.projet_id = sa.projet_id AND (j.apres IS NULL OR c.jour > j.apres)
                                              AND (j.jusqua IS NULL OR c.jour <= j.jusqua)`
           : ''
       }
      WHERE ${condition} AND ${periode} GROUP BY 1, 2, 3, 4, 5, 6`;
  const planifie = cumul('travail_planifie', '$1::date IS NOT NULL');
  const sources = {
    impute: cumul('imputation', 'c.jour <= $1::date'),
    restant: `${cumul('imputation', 'c.jour > $1::date')} UNION ALL ${planifie}`,
    // Personnes (point 15) : toute la charge, imputée ou planifiée (jamais à 0 en base).
    personnes: `${cumul('imputation', 'true')} UNION ALL ${planifie}`,
  }[d.valeur];
  const personne = d.valeur === 'personnes' ? 's.ressource_id' : 'NULL::int';
  return `WITH RECURSIVE brut AS (${sources}),
     portee AS (
       SELECT id FROM projet WHERE id = $4::int
       UNION SELECT p.id FROM projet p JOIN portee q ON p.parent_id = q.id)
     SELECT s.projet_id, s.activite_id AS element_id, u.equipe_id, to_char(b.mois, 'YYYY-MM') AS mois,
            b.statut, b.poste, b.site, b.jalon, ${personne} AS personne, (sum(b.charge) * 100)::float8 AS centi
       FROM brut b
       JOIN assignation s ON s.id = b.assignation_id
       JOIN projet p ON p.id = s.projet_id AND NOT p.est_modele
       JOIN utilisateur u ON u.id = s.ressource_id
      WHERE ($4::int IS NULL OR p.id IN (SELECT id FROM portee))
        AND ($5::text IS NULL OR u.equipe_id::text = $5 OR ($5 = 'aucune' AND u.equipe_id IS NULL))
      GROUP BY 1, 2, 3, b.mois, b.statut, b.poste, b.site, b.jalon, personne`;
};

/** Charges d'une définition et libellés nécessaires (mêmes projets que `lireChargeFine`, point 6). */
export async function lireSurMesure(
  db: Db,
  acteur: Acteur,
  d: Definition,
  lecture: string,
  exerciceDebut: number,
): Promise<{ faits: Fait[]; ref: Referentiel }> {
  const ref: Referentiel = {
    projets: new Map(),
    niveaux: new Map(),
    activites: new Map(),
    equipes: new Map(),
    postes: new Map(),
    sites: new Map(),
    jalons: new Map(),
    exerciceDebut,
  };
  if ((d.projet ?? 0) > MAX_ID) return { faits: [], ref };
  const { du, avant } = bornes(d, lecture, exerciceDebut);
  let intervalles: Intervalle[] | null = null;
  if (parJalons(d.colonnes)) {
    const r = decouperJalons(await lireJalonsProjets(db), d.colonnes, d.maturite);
    intervalles = r.intervalles;
    ref.jalons = r.colonnes;
  }
  const { rows } = await db.query<Fait>(sqlFaits(d), [
    lecture,
    du,
    avant,
    d.projet ?? null,
    d.equipe === undefined ? null : String(d.equipe),
    ...(intervalles === null
      ? []
      : [
          intervalles.map((i) => i.projet_id),
          intervalles.map((i) => i.apres),
          intervalles.map((i) => i.jusqua),
          intervalles.map((i) => i.cle),
        ]),
  ]);
  const lisibles =
    acteur.role === 'administrateur' || estChef(acteur.role)
      ? null
      : new Set((await projetsVisibles(db, acteur)).map((p) => p.id));
  const faits = rows
    .filter((r) => lisibles === null || lisibles.has(r.projet_id))
    .map((r) => ({ ...r, centi: Math.round(r.centi) }));

  const retenir = (ecritures: Map<string, string>, s: string | null): void => {
    if (s === null) return;
    const garde = ecritures.get(s.toLowerCase());
    if (garde === undefined || s < garde) ecritures.set(s.toLowerCase(), s);
  };
  for (const f of faits) {
    retenir(ref.postes, f.poste);
    retenir(ref.sites, f.site);
  }

  const ids = [...new Set(faits.map((f) => f.projet_id))];
  if (ids.length === 0) return { faits, ref };
  const { rows: projets } = await db.query<{
    id: number;
    code: string;
    nom: string;
    parent_id: number | null;
  }>(
    litNiveaux(d)
      ? `WITH RECURSIVE a AS (
           SELECT id, code, nom, parent_id FROM projet WHERE id = ANY($1::int[])
           UNION SELECT p.id, p.code, p.nom, p.parent_id FROM projet p JOIN a ON p.id = a.parent_id)
         SELECT * FROM a`
      : 'SELECT id, code, nom, parent_id FROM projet WHERE id = ANY($1::int[])',
    [ids],
  );
  const parents = new Map(projets.map((p) => [p.id, p.parent_id]));
  for (const { id, code, nom } of projets) {
    // un ancêtre que l'utilisateur ne lit pas est sauté (point 3)
    if (lisibles === null || lisibles.has(id)) ref.projets.set(id, { code, nom });
  }
  if (litNiveaux(d)) {
    for (const id of ids) {
      const chaine: number[] = [];
      for (let p: number | null | undefined = id; p != null; p = parents.get(p)) {
        if (ref.projets.has(p)) chaine.unshift(p);
      }
      ref.niveaux.set(id, [chaine[0]!, chaine[1] ?? chaine[0]!]);
    }
  }
  const { rows: equipes } = await db.query<{ id: number; nom: string }>(
    'SELECT id, nom FROM equipe',
  );
  for (const e of equipes) ref.equipes.set(e.id, e.nom);
  const otp = d.lignes.includes('otp') ? await lireOtpActivitesProjets(db, acteur, ids) : null;
  // Ordre de l'arbre : une activité de premier niveau (WBS sans point) précède toutes celles qu'elle contient.
  let racine = 0;
  (await lireArbreWbs(db, ids)).forEach((a, rang) => {
    if (!a.wbs.includes('.')) racine = a.element_id;
    const activite: Activite = {
      projet_id: a.projet_id,
      wbs: a.wbs,
      nom: a.nom,
      racine,
      otp: otp?.get(a.element_id)?.otp_effectif ?? null,
      rang,
    };
    ref.activites.set(a.element_id, activite);
  });
  return { faits, ref };
}
