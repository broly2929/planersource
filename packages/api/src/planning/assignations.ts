import type { Db } from '../db/erreurs.js';
import { enregistrer, verrouiller } from './historique.js';

export interface Assignation {
  id: number;
  activite_id: number;
  projet_id: number;
  ressource_id: number;
  taux: number;
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  /** Charge calculée depuis le taux à chaque calcul (D-276 ; REGUL et ETAL, D-296). */
  charge_depuis_taux: boolean;
  /** Imputations écrites par le serveur (D-418) : REGUL et charge depuis le taux seulement. */
  imputation_auto: boolean;
  /** Mode de l'imputation automatique (D-423) : taux fixe, ou temps restant (sans charge depuis le taux). */
  imputation_auto_mode: ModeImputationAuto;
}

export type ModeImputationAuto = 'taux' | 'reste';

const COLONNES =
  'id, activite_id, projet_id, ressource_id, taux, charge_assignee, charge_reelle, reste_a_faire, charge_depuis_taux, imputation_auto, imputation_auto_mode';

export async function lireAssignations(db: Db, projetId: number): Promise<Assignation[]> {
  const { rows } = await db.query<Assignation>(
    `SELECT ${COLONNES} FROM assignation WHERE projet_id = $1 ORDER BY id`,
    [projetId],
  );
  return rows;
}

export async function lireAssignation(db: Db, id: number): Promise<Assignation | null> {
  const { rows } = await db.query<Assignation>(
    `SELECT ${COLONNES} FROM assignation WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export interface NouvelleAssignation {
  ressource_id: number;
  taux: number;
  charge_assignee: number;
  charge_depuis_taux?: boolean;
  /** Copie et modèle (D-418 point 40) : jamais donné, faux. */
  imputation_auto?: boolean;
  /** D-423 : 'taux' par défaut (copie et modèle : jamais donné). */
  imputation_auto_mode?: ModeImputationAuto;
}

/** Sans transaction interne (l'appelant l'ouvre) : le reste à faire initial est la charge assignée. */
export async function creerAssignation(
  db: Db,
  par: number,
  activiteId: number,
  projetId: number,
  d: NouvelleAssignation,
): Promise<Assignation> {
  const { rows } = await db.query<Assignation>(
    `INSERT INTO assignation (activite_id, projet_id, ressource_id, taux, charge_assignee, reste_a_faire,
                              charge_depuis_taux, imputation_auto, imputation_auto_mode)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8) RETURNING ${COLONNES}`,
    [
      activiteId,
      projetId,
      d.ressource_id,
      d.taux,
      d.charge_assignee,
      d.charge_depuis_taux ?? false,
      d.imputation_auto ?? false,
      d.imputation_auto ? (d.imputation_auto_mode ?? 'taux') : 'taux',
    ],
  );
  const assignation = rows[0]!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'assignation',
    avant: null,
    apres: assignation,
    projetId,
  });
  return assignation;
}

/**
 * Invariant (D-324) : charge assignée = charge réelle + reste à faire. `charge_assignee` donné : reste = charge −
 * réel ; `reste_a_faire` donné : charge = réel + reste (l'appelant n'en donne qu'un, contrôles faits avant). Les
 * champs modifiés sont historisés (D-034). Dans une transaction.
 */
export async function modifierAssignation(
  db: Db,
  par: number,
  id: number,
  d: Pick<Assignation, 'taux' | 'charge_depuis_taux'> & {
    /**
     * absent : inchangé ; en `'taux'`, `charge_depuis_taux` faux le remet toujours à faux (D-418 point 32) ; en
     * `'reste'`, indépendant de `charge_depuis_taux` (D-423 point 45)
     */
    imputation_auto?: boolean | undefined;
    /** absent : inchangé ; remis à `'taux'` quand `imputation_auto` est faux (D-423 point 45) */
    imputation_auto_mode?: ModeImputationAuto | undefined;
    charge_assignee?: number | undefined;
    reste_a_faire?: number | undefined;
  },
): Promise<Assignation | null> {
  await verrouiller(db, 'assignation', id);
  const avant = await lireAssignation(db, id);
  const modeVoulu = d.imputation_auto_mode ?? avant?.imputation_auto_mode ?? 'taux';
  const autoVoulu = d.imputation_auto ?? avant?.imputation_auto ?? false;
  const auto = modeVoulu === 'reste' ? autoVoulu : d.charge_depuis_taux && autoVoulu;
  const { rows } = await db.query<Assignation>(
    `UPDATE assignation
        SET taux = $2, charge_depuis_taux = $5,
            imputation_auto = $6::boolean, imputation_auto_mode = $7::text,
            charge_assignee = CASE WHEN $3::numeric IS NOT NULL THEN $3::numeric
                                   WHEN $4::numeric IS NOT NULL THEN charge_reelle + $4::numeric
                                   ELSE charge_assignee END,
            reste_a_faire = CASE WHEN $3::numeric IS NOT NULL THEN $3::numeric - charge_reelle
                                 WHEN $4::numeric IS NOT NULL THEN $4::numeric
                                 ELSE reste_a_faire END
      WHERE id = $1 RETURNING ${COLONNES}`,
    [
      id,
      d.taux,
      d.charge_assignee ?? null,
      d.reste_a_faire ?? null,
      d.charge_depuis_taux,
      auto,
      auto ? modeVoulu : 'taux',
    ],
  );
  const apres = rows[0] ?? null;
  if (avant && apres) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'assignation',
      avant,
      apres,
      projetId: apres.projet_id,
    });
  }
  return apres;
}

/** Activité finie (D-324, point 6) : reste 0 et charge = réel pour chaque assignation, historisé. Dans une transaction. */
export async function finirAssignations(db: Db, par: number, activiteId: number): Promise<void> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM assignation WHERE activite_id = $1 ORDER BY id FOR UPDATE',
    [activiteId],
  );
  for (const { id } of rows) {
    const courante = (await lireAssignation(db, id))!;
    await modifierAssignation(db, par, id, {
      taux: courante.taux,
      charge_depuis_taux: courante.charge_depuis_taux,
      reste_a_faire: 0,
    });
  }
}

/**
 * Activité sortie des modes REGUL et ETAL (D-276, point 13, modifié par D-296) : le champ `charge_depuis_taux` repasse à faux sur ses
 * assignations, historisé ; la charge garde sa dernière valeur. Dans une transaction.
 */
export async function decocherChargeDepuisTaux(
  db: Db,
  par: number,
  activiteId: number,
): Promise<void> {
  const { rows } = await db.query<Assignation>(
    `SELECT ${COLONNES} FROM assignation WHERE activite_id = $1 AND charge_depuis_taux
      ORDER BY id FOR UPDATE`,
    [activiteId],
  );
  for (const avant of rows) {
    const { rows: r } = await db.query<Assignation>(
      `UPDATE assignation SET charge_depuis_taux = false WHERE id = $1 RETURNING ${COLONNES}`,
      [avant.id],
    );
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'assignation',
      avant,
      apres: r[0]!,
      projetId: avant.projet_id,
    });
  }
}

/**
 * Activité sortie du mode REGUL (ETAL compris, D-418 point 32) : `imputation_auto` repasse à faux sur ses assignations,
 * historisé ; les imputations déjà écrites restent. Dans une transaction.
 */
export async function decocherImputationAuto(
  db: Db,
  par: number,
  activiteId: number,
): Promise<void> {
  const { rows } = await db.query<Assignation>(
    `SELECT ${COLONNES} FROM assignation WHERE activite_id = $1 AND imputation_auto
      ORDER BY id FOR UPDATE`,
    [activiteId],
  );
  for (const avant of rows) {
    const { rows: r } = await db.query<Assignation>(
      `UPDATE assignation SET imputation_auto = false, imputation_auto_mode = 'taux'
        WHERE id = $1 RETURNING ${COLONNES}`,
      [avant.id],
    );
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'assignation',
      avant,
      apres: r[0]!,
      projetId: avant.projet_id,
    });
  }
}

/** Dans une transaction : supprimée seulement si la charge réelle vaut 0. */
export async function supprimerAssignation(db: Db, par: number, id: number): Promise<boolean> {
  const avant = await lireAssignation(db, id);
  const { rowCount } = await db.query(
    'DELETE FROM assignation WHERE id = $1 AND charge_reelle = 0',
    [id],
  );
  if (!avant || !rowCount) return false;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'assignation',
    avant,
    apres: null,
    projetId: avant.projet_id,
  });
  return true;
}
