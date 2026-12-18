import type { Db } from '../db/erreurs.js';
import { enregistrer, verrouiller } from './historique.js';

export interface Calendrier {
  id: number;
  nom: string;
  jours_travailles: number[];
  est_defaut: boolean;
  /** Congés prévisionnels par an (D-441), 0 à 366. */
  conges_annuels: number;
  /** Date de bascule « congés connus jusqu'au » (D-441), AAAA-MM-JJ ou null. */
  conges_connus_jusqu_au: string | null;
  feries: { jour: string; libelle: string }[];
}

interface CalendrierRow {
  id: number;
  nom: string;
  jours_travailles: number[];
  est_defaut: boolean;
  conges_annuels: number;
  conges_connus_jusqu_au: string | null;
  feries: { jour: string; libelle: string }[];
}

const SELECT = `
  SELECT c.id, c.nom, c.jours_travailles, c.est_defaut,
         c.conges_annuels::float8 AS conges_annuels,
         to_char(c.conges_connus_jusqu_au, 'YYYY-MM-DD') AS conges_connus_jusqu_au,
         COALESCE((SELECT json_agg(json_build_object('jour', to_char(f.jour, 'YYYY-MM-DD'), 'libelle', f.libelle)
                                   ORDER BY f.jour)
                     FROM calendrier_ferie f WHERE f.calendrier_id = c.id), '[]'::json) AS feries
    FROM calendrier c`;

export async function lireCalendriers(db: Db): Promise<Calendrier[]> {
  const { rows } = await db.query<CalendrierRow>(`${SELECT} ORDER BY c.id`);
  return rows;
}

export async function lireCalendrier(db: Db, id: number): Promise<Calendrier | null> {
  const { rows } = await db.query<CalendrierRow>(`${SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ?? null;
}

/** Sans transaction interne (l'appelant l'ouvre). Les jours fériés ne sont pas historisés (D-034). */
export async function creerCalendrier(
  db: Db,
  par: number,
  data: {
    nom: string;
    jours_travailles: number[];
    conges_annuels?: number | undefined;
    conges_connus_jusqu_au?: string | null | undefined;
  },
): Promise<Calendrier> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO calendrier (nom, jours_travailles, conges_annuels, conges_connus_jusqu_au)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [
      data.nom,
      data.jours_travailles,
      data.conges_annuels ?? 0,
      data.conges_connus_jusqu_au ?? null,
    ],
  );
  const calendrier = (await lireCalendrier(db, rows[0]!.id))!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'calendrier',
    avant: null,
    apres: calendrier,
  });
  return calendrier;
}

/** Dans une transaction : null si le calendrier n'existe pas. */
export async function modifierCalendrier(
  db: Db,
  par: number,
  id: number,
  d: {
    nom?: string | undefined;
    jours_travailles?: number[] | undefined;
    conges_annuels?: number | undefined;
    conges_connus_jusqu_au?: string | null | undefined;
  },
): Promise<Calendrier | null> {
  await verrouiller(db, 'calendrier', id);
  const avant = await lireCalendrier(db, id);
  if (!avant) return null;
  // `conges_connus_jusqu_au` : absent = inchangé, null = effacé (D-441) ; d'où l'indicateur $5.
  await db.query(
    `UPDATE calendrier SET nom = COALESCE($2, nom),
            jours_travailles = COALESCE($3::smallint[], jours_travailles),
            conges_annuels = COALESCE($4::numeric, conges_annuels),
            conges_connus_jusqu_au = CASE WHEN $5::boolean THEN $6::date ELSE conges_connus_jusqu_au END
      WHERE id = $1`,
    [
      id,
      d.nom ?? null,
      d.jours_travailles ?? null,
      d.conges_annuels ?? null,
      d.conges_connus_jusqu_au !== undefined,
      d.conges_connus_jusqu_au ?? null,
    ],
  );
  const apres = (await lireCalendrier(db, id))!;
  await enregistrer(db, { utilisateurId: par, entite: 'calendrier', avant, apres });
  return apres;
}

/**
 * Dans une transaction : false si le calendrier n'existe pas ; une clé étrangère ou un déclencheur refuse (409, l'appelant
 * annule tout). D-327 (2b) : si seuls des utilisateurs supprimés l'utilisent, ils passent d'abord au calendrier par
 * défaut, une entrée d'historique chacun. Le calendrier par défaut n'est jamais vidé de cette façon.
 */
export async function supprimerCalendrier(db: Db, par: number, id: number): Promise<boolean> {
  await verrouiller(db, 'calendrier', id);
  const avant = await lireCalendrier(db, id);
  if (!avant) return false;
  if (!avant.est_defaut) {
    const { rows: users } = await db.query<{
      id: number;
      nom: string;
      role: string;
      supprime: boolean;
    }>(
      `SELECT id, nom, role, supprime_le IS NOT NULL AS supprime FROM utilisateur
        WHERE calendrier_id = $1 ORDER BY id FOR UPDATE`,
      [id],
    );
    if (users.length > 0 && users.every((u) => u.supprime)) {
      const defaut = (await db.query<{ id: number }>('SELECT id FROM calendrier WHERE est_defaut'))
        .rows[0]!.id;
      for (const u of users) {
        await db.query('UPDATE utilisateur SET calendrier_id = $2 WHERE id = $1', [u.id, defaut]);
        const objet = { id: u.id, nom: u.nom, role: u.role, calendrier_id: id };
        const apres = { ...objet, calendrier_id: defaut };
        await enregistrer(db, { utilisateurId: par, entite: 'utilisateur', avant: objet, apres });
      }
    }
  }
  const { rowCount } = await db.query('DELETE FROM calendrier WHERE id = $1', [id]);
  if (!rowCount) return false;
  await enregistrer(db, { utilisateurId: par, entite: 'calendrier', avant, apres: null });
  return true;
}
