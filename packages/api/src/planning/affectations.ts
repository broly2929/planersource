import type { Db } from '../db/erreurs.js';
import { enregistrer, verrouiller } from './historique.js';

export interface Affectation {
  id: number;
  projet_id: number;
  ressource_id: number;
  taux: number;
  date_debut: string | null;
  date_fin: string | null;
}

const COLONNES = 'id, projet_id, ressource_id, taux, date_debut, date_fin';

export async function lireAffectations(db: Db, projetId: number): Promise<Affectation[]> {
  const { rows } = await db.query<Affectation>(
    `SELECT ${COLONNES} FROM affectation_projet WHERE projet_id = $1 ORDER BY id`,
    [projetId],
  );
  return rows;
}

export async function lireAffectation(db: Db, id: number): Promise<Affectation | null> {
  const { rows } = await db.query<Affectation>(
    `SELECT ${COLONNES} FROM affectation_projet WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export type NouvelleAffectation = Omit<Affectation, 'id'>;

/** Sans transaction interne (l'appelant l'ouvre) : réutilisable par la copie de projet (lot 1b). */
export async function creerAffectation(
  db: Db,
  par: number,
  d: NouvelleAffectation,
): Promise<Affectation> {
  return (await inserer(db, par, d, ''))!;
}

/** Comme `creerAffectation` ; null, rien d'écrit, si la ressource est déjà affectée (écriture concurrente comprise). */
export function creerAffectationSiAbsente(
  db: Db,
  par: number,
  d: NouvelleAffectation,
): Promise<Affectation | null> {
  return inserer(db, par, d, 'ON CONFLICT (projet_id, ressource_id) DO NOTHING');
}

async function inserer(
  db: Db,
  par: number,
  d: NouvelleAffectation,
  conflit: '' | 'ON CONFLICT (projet_id, ressource_id) DO NOTHING',
): Promise<Affectation | null> {
  const { rows } = await db.query<Affectation>(
    `INSERT INTO affectation_projet (projet_id, ressource_id, taux, date_debut, date_fin)
     VALUES ($1, $2, $3, $4, $5) ${conflit} RETURNING ${COLONNES}`,
    [d.projet_id, d.ressource_id, d.taux, d.date_debut, d.date_fin],
  );
  const affectation = rows[0];
  if (!affectation) return null;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'affectation',
    avant: null,
    apres: affectation,
    projetId: affectation.projet_id,
  });
  return affectation;
}

/** Dans une transaction : l'historique et la modification sont atomiques. */
export async function modifierAffectation(
  db: Db,
  par: number,
  id: number,
  d: Pick<Affectation, 'taux' | 'date_debut' | 'date_fin'>,
): Promise<Affectation | null> {
  await verrouiller(db, 'affectation_projet', id);
  const avant = await lireAffectation(db, id);
  const { rows } = await db.query<Affectation>(
    `UPDATE affectation_projet SET taux = $2, date_debut = $3, date_fin = $4
      WHERE id = $1 RETURNING ${COLONNES}`,
    [id, d.taux, d.date_debut, d.date_fin],
  );
  const apres = rows[0] ?? null;
  if (avant && apres) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'affectation',
      avant,
      apres,
      projetId: apres.projet_id,
    });
  }
  return apres;
}

/** Dans une transaction. */
export async function supprimerAffectation(db: Db, par: number, id: number): Promise<void> {
  const avant = await lireAffectation(db, id);
  await db.query('DELETE FROM affectation_projet WHERE id = $1', [id]);
  if (avant) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'affectation',
      avant,
      apres: null,
      projetId: avant.projet_id,
    });
  }
}

/**
 * Seule une ressource active peut être affectée à un projet. `verrou` : relecture dans la transaction d'écriture, avec
 * `FOR KEY SHARE` (SEC-55, D-420).
 */
export async function estRessourceActive(
  db: Db,
  utilisateurId: number,
  verrou = false,
): Promise<boolean> {
  const { rowCount } = await db.query(
    `SELECT 1 FROM utilisateur WHERE id = $1 AND est_ressource AND actif${verrou ? ' FOR KEY SHARE' : ''}`,
    [utilisateurId],
  );
  return (rowCount ?? 0) > 0;
}

/** Plafond d'une affectation en masse, cases et équipe réunies (SEC-160, D-460). */
export const MAX_AFFECTATIONS = 500;

export interface LotAffectations {
  projet_id: number;
  ressource_ids: number[];
  equipe_id: number | null;
  taux: number;
  date_debut: string | null;
  date_fin: string | null;
}

export interface ResultatLot {
  creees: Affectation[];
  deja_affectees: number[];
  /** nombre de membres ignorés (SEC-158 : jamais leurs identifiants) */
  ignorees: number;
}

/**
 * Affectation en masse (D-450, SPEC §3 points 3 à 6), dans la transaction de l'appelant : ressources listées (toutes
 * actives, sinon refus) et membres de l'équipe (ressources actives non supprimées ; les autres ignorés) ; déjà
 * affectées ni recréées ni modifiées. Contrôles faits sous verrou des lignes lues (FOR KEY SHARE). Un refus n'écrit rien.
 */
export async function affecterEnMasse(
  db: Db,
  par: number,
  d: LotAffectations,
): Promise<ResultatLot | 'equipe_inconnue' | 'trop_de_ressources' | 'ressource_inactive'> {
  if (d.equipe_id !== null) {
    const eq = await db.query('SELECT 1 FROM equipe WHERE id = $1 FOR KEY SHARE', [d.equipe_id]);
    if (!eq.rowCount) return 'equipe_inconnue';
  }
  // SEC-159 : listées et membres verrouillés en une requête, ordre global par identifiant
  const { rows: personnes } = await db.query<{ id: number; active: boolean; membre: boolean }>(
    `SELECT id, (est_ressource AND actif AND supprime_le IS NULL) AS active,
            (equipe_id IS NOT DISTINCT FROM $2::int AND $2::int IS NOT NULL) AS membre
       FROM utilisateur WHERE id = ANY($1::int[]) OR equipe_id = $2::int ORDER BY id FOR KEY SHARE`,
    [d.ressource_ids, d.equipe_id],
  );
  const actives = new Set(personnes.filter((p) => p.active).map((p) => p.id));
  const membres = personnes.filter((p) => p.membre);
  const ignorees = membres.filter((m) => !m.active).length;
  const voulues = [
    ...new Set([...d.ressource_ids, ...membres.filter((m) => m.active).map((m) => m.id)]),
  ].sort((x, y) => x - y);
  // SEC-163 : compté sur les lignes verrouillées
  if (voulues.length > MAX_AFFECTATIONS) return 'trop_de_ressources';
  if (d.ressource_ids.some((id) => !actives.has(id))) return 'ressource_inactive';
  const { rows: deja } = await db.query<{ ressource_id: number }>(
    'SELECT ressource_id FROM affectation_projet WHERE projet_id = $1 AND ressource_id = ANY($2::int[])',
    [d.projet_id, voulues],
  );
  const dejaIds = new Set(deja.map((x) => x.ressource_id));
  const creees: Affectation[] = [];
  for (const ressource_id of voulues) {
    if (dejaIds.has(ressource_id)) continue;
    creees.push(
      await creerAffectation(db, par, {
        projet_id: d.projet_id,
        ressource_id,
        taux: d.taux,
        date_debut: d.date_debut,
        date_fin: d.date_fin,
      }),
    );
  }
  return {
    creees,
    deja_affectees: voulues.filter((x) => dejaIds.has(x)),
    ignorees,
  };
}

/** Les dates facultatives sont cohérentes : la fin n'est pas antérieure au début. */
export const datesCoherentes = (debut: string | null, fin: string | null): boolean =>
  debut === null || fin === null || fin >= debut;
