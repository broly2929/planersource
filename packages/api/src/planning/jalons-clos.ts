import { compilerCalendrier, dateJalon, joursDepuis, versJour } from '@planersource/engine';
import type { Db } from '../db/erreurs.js';
import { sqlTravailPropre } from './enveloppes.js';

interface Noeud {
  id: number;
  parent_id: number | null;
  /** projet hors calcul : toutes ses activités sont lues */
  hors_calcul: boolean;
  flottant: boolean;
  /** date « pas avant » d'un jalon flottant */
  date_validee: string | null;
  debut: string | null;
  fin: string | null;
  /** travail propre d'une activité parente (enveloppe, D-517 point 7) */
  propre_debut: string | null;
  propre_fin: string | null;
  debut_projet: string;
}

interface Lien {
  predecesseur_id: number;
  successeur_id: number;
  type: 'FD' | 'DD' | 'FF';
  delai: number;
}

/**
 * Jalons flottants hors calcul placés après une activité corrigée (D-491, SPEC §6 « Calcul global » point 1) : règle
 * du moteur (`dateJalon`) avec le début du projet pour seul plancher, sans D0. Un jalon atteint par une activité
 * corrigée l'est directement, par une activité parente ou par d'autres jalons flottants. Écrit les dates changées et
 * renvoie les jalons concernés. Modèles exceptés.
 */
export async function redaterJalonsClos(
  db: Db,
  effectifs: number[],
  corrigees: readonly number[],
): Promise<number[]> {
  const { rows: liens } = await db.query<Lien>(
    `SELECT d.predecesseur_id, d.successeur_id, d.type, d.delai
       FROM dependance d JOIN projet p ON p.id = d.projet_id
      WHERE NOT (p.id = ANY($1)) AND NOT p.est_modele ORDER BY d.id`,
    [effectifs],
  );
  if (liens.length === 0) return [];
  // éléments hors calcul, et prédécesseurs d'un projet calculé avec leurs dates enregistrées
  const { rows: noeuds } = await db.query<Noeud>(
    `SELECT e.id, e.parent_id, NOT p.est_modele AND NOT (p.id = ANY($1)) AS hors_calcul,
            COALESCE(j.type = 'flottant', false)
              AND NOT p.est_modele AND NOT (p.id = ANY($1)) AS flottant,
            j.date_validee::text AS date_validee, p.date_debut::text AS debut_projet,
            COALESCE(a.debut_planifie, j.date_planifiee)::text AS debut,
            COALESCE(a.fin_planifiee, j.date_planifiee)::text AS fin,
            o.debut::text AS propre_debut, o.fin::text AS propre_fin
       FROM element e JOIN projet p ON p.id = e.projet_id
       LEFT JOIN activite a ON a.id = e.id LEFT JOIN jalon j ON j.id = e.id
       LEFT JOIN LATERAL ${sqlTravailPropre('e.id')} o
         ON EXISTS (SELECT 1 FROM element c WHERE c.parent_id = e.id)
      WHERE (NOT (p.id = ANY($1)) AND NOT p.est_modele) OR e.id = ANY($2) ORDER BY e.id`,
    [effectifs, liens.map((l) => l.predecesseur_id)],
  );
  const parId = new Map(noeuds.map((n) => [n.id, n]));
  // hors calcul seulement : d'un projet calculé, seuls les prédécesseurs sont lus, pas toutes leurs sous-activités
  const enfants = new Map<number, number[]>();
  for (const n of noeuds) {
    if (n.parent_id === null || !n.hors_calcul) continue;
    const freres = enfants.get(n.parent_id);
    if (freres) freres.push(n.id);
    else enfants.set(n.parent_id, [n.id]);
  }
  const parSuccesseur = new Map<number, Lien[]>();
  for (const l of liens) {
    const siens = parSuccesseur.get(l.successeur_id);
    if (siens) siens.push(l);
    else parSuccesseur.set(l.successeur_id, [l]);
  }
  /** L'élément et ses activités parentes. */
  const lignee = (id: number): number[] => {
    const ids: number[] = [];
    for (let n = parId.get(id); n; n = n.parent_id === null ? undefined : parId.get(n.parent_id))
      ids.push(n.id);
    return ids;
  };
  /** Un jalon suit les dépendances vers lui et vers ses activités parentes (SPEC §5.3). */
  const contraintes = new Map(
    noeuds
      .filter((n) => n.flottant)
      .map((n) => [n.id, lignee(n.id).flatMap((x) => parSuccesseur.get(x) ?? [])]),
  );
  const suivants = new Map<number, number[]>();
  for (const [jalon, siens] of contraintes) {
    for (const l of siens) {
      const deja = suivants.get(l.predecesseur_id);
      if (deja) deja.push(jalon);
      else suivants.set(l.predecesseur_id, [jalon]);
    }
  }
  /** Jalons placés après un élément, directement ou par une de ses activités parentes. */
  const apres = (id: number): number[] => lignee(id).flatMap((x) => suivants.get(x) ?? []);
  // jalons atteints depuis les activités corrigées
  const atteints = new Set<number>();
  const file = [...corrigees];
  for (let id = file.pop(); id !== undefined; id = file.pop()) {
    for (const jalon of apres(id)) {
      if (atteints.has(jalon)) continue;
      atteints.add(jalon);
      file.push(jalon);
    }
  }
  if (atteints.size === 0) return [];

  const { rows: cals } = await db.query<{ id: number; jours: number[]; feries: string[] }>(
    `SELECT c.id, c.jours_travailles::int[] AS jours,
            COALESCE((SELECT array_agg(f.jour::text) FROM calendrier_ferie f
                       WHERE f.calendrier_id = c.id), '{}') AS feries
       FROM calendrier c WHERE c.est_defaut`,
  );
  const c = cals[0]!;
  const cal = compilerCalendrier({ id: c.id, joursTravailles: c.jours, feries: c.feries });

  // chaque jalon après les jalons atteints dont il dépend ; parcours itératif, une chaîne peut être longue
  const attendus = new Map([...atteints].map((id) => [id, 0]));
  for (const id of atteints)
    for (const jalon of apres(id)) attendus.set(jalon, attendus.get(jalon)! + 1);
  const ordre = [...atteints].filter((id) => attendus.get(id) === 0);
  for (let i = 0; i < ordre.length; i += 1) {
    for (const jalon of apres(ordre[i]!)) {
      const reste = attendus.get(jalon)! - 1;
      attendus.set(jalon, reste);
      if (reste === 0) ordre.push(jalon);
    }
  }
  // cycle par une activité parente (le moteur le refuserait, §5.3) : les jalons concernés en dernier, une seule fois
  const places = new Set(ordre);
  ordre.push(...[...atteints].filter((id) => !places.has(id)));

  /** Dates d'un élément : les siennes, ou celles de ses feuilles et de son travail propre pour une activité parente hors calcul. */
  const dates = (racine: number): { debut: number; fin: number } | null => {
    let debut = Infinity;
    let fin = -Infinity;
    const etendre = (d: string | null, f: string | null): void => {
      if (d === null || f === null) return;
      debut = Math.min(debut, joursDepuis(d));
      fin = Math.max(fin, joursDepuis(f));
    };
    const pile = [racine];
    for (let id = pile.pop(); id !== undefined; id = pile.pop()) {
      const sous = enfants.get(id);
      const n = parId.get(id);
      if (sous) {
        for (const x of sous) pile.push(x);
        if (n) etendre(n.propre_debut, n.propre_fin);
      } else if (n) etendre(n.debut, n.fin);
    }
    return debut === Infinity ? null : { debut, fin };
  };
  const changes: { id: number; date: string }[] = [];
  for (const id of ordre) {
    const n = parId.get(id)!;
    const { date } = dateJalon(
      cal,
      {
        type: 'jalon',
        id,
        projetId: 0,
        parentId: n.parent_id,
        rang: 1,
        nature: 'flottant',
        ...(n.date_validee ? { dateValidee: n.date_validee } : {}),
      },
      joursDepuis(n.debut_projet),
      contraintes.get(id)!.flatMap((l) => {
        const p = dates(l.predecesseur_id);
        return p ? [{ type: l.type, delai: l.delai, debutP: p.debut, finP: p.fin }] : [];
      }),
    );
    const jour = versJour(date);
    if (jour === n.debut) continue;
    n.debut = jour;
    n.fin = jour;
    changes.push({ id, date: jour });
  }
  if (changes.length > 0) {
    await db.query(
      `UPDATE jalon SET date_planifiee = u.d::date
         FROM unnest($1::int[], $2::text[]) AS u(id, d) WHERE jalon.id = u.id`,
      [changes.map((x) => x.id), changes.map((x) => x.date)],
    );
  }
  return changes.map((x) => x.id);
}
