import type { Db } from '../db/erreurs.js';
import { creerAffectation, MAX_AFFECTATIONS } from './affectations.js';
import { creerAssignation, type Assignation } from './assignations.js';

export interface AssignationEquipe {
  activite_id: number;
  projet_id: number;
  equipe_id: number;
  taux: number;
  charge_assignee: number;
  charge_depuis_taux: boolean;
  /** membres absents du projet : affectés à 100 % sans dates avant d'être assignés */
  affecter: boolean;
}

export interface ResultatEquipe {
  creees: Assignation[];
  affectees: number;
  deja_assignees: number;
  non_affectees: number;
  /** nombre de membres qui ne sont pas des ressources actives (SEC-158 : jamais leurs identifiants) */
  ignorees: number;
}

/**
 * Assigne à une activité les membres d'une équipe, copiée à l'instant (D-494, SPEC §3 « Assigner une équipe à une
 * activité » points 3 à 5), dans la transaction de l'appelant. Membres lus sous verrou, par identifiant (SEC-159).
 * Un refus n'écrit rien.
 */
export async function assignerEquipe(
  db: Db,
  par: number,
  d: AssignationEquipe,
): Promise<ResultatEquipe | 'equipe_inconnue' | 'trop_de_ressources'> {
  const equipe = await db.query('SELECT 1 FROM equipe WHERE id = $1 FOR KEY SHARE', [d.equipe_id]);
  if (!equipe.rowCount) return 'equipe_inconnue';
  const { rows: membres } = await db.query<{ id: number; active: boolean }>(
    `SELECT id, (est_ressource AND actif AND supprime_le IS NULL) AS active
       FROM utilisateur WHERE equipe_id = $1 ORDER BY id FOR KEY SHARE`,
    [d.equipe_id],
  );
  const actives = membres.filter((m) => m.active).map((m) => m.id);
  if (actives.length > MAX_AFFECTATIONS) return 'trop_de_ressources';
  const { rows: etats } = await db.query<{ id: number; affecte: boolean; assigne: boolean }>(
    `SELECT u.id,
            EXISTS (SELECT 1 FROM affectation_projet a WHERE a.projet_id = $2 AND a.ressource_id = u.id) AS affecte,
            EXISTS (SELECT 1 FROM assignation s WHERE s.activite_id = $3 AND s.ressource_id = u.id) AS assigne
       FROM unnest($1::int[]) AS u(id) ORDER BY u.id`,
    [actives, d.projet_id, d.activite_id],
  );
  const r: ResultatEquipe = {
    creees: [],
    affectees: 0,
    deja_assignees: 0,
    non_affectees: 0,
    ignorees: membres.length - actives.length,
  };
  for (const { id, affecte, assigne } of etats) {
    if (assigne) {
      r.deja_assignees += 1;
      continue;
    }
    if (!affecte && !d.affecter) {
      r.non_affectees += 1;
      continue;
    }
    if (!affecte) {
      await creerAffectation(db, par, {
        projet_id: d.projet_id,
        ressource_id: id,
        taux: 100,
        date_debut: null,
        date_fin: null,
      });
      r.affectees += 1;
    }
    r.creees.push(
      await creerAssignation(db, par, d.activite_id, d.projet_id, {
        ressource_id: id,
        taux: d.taux,
        charge_assignee: d.charge_assignee,
        charge_depuis_taux: d.charge_depuis_taux,
      }),
    );
  }
  return r;
}
