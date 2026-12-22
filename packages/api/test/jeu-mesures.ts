/**
 * Jeu de mesures (lot rapidite-2, D-480) : volumétrie réduite (`jeu-volumetrie.ts`), complétée en SQL, sans hasard, par
 * des imputations du lundi 21/12/2026 au vendredi 26/02/2027 (semaines à cheval sur deux mois et deux années), des
 * feuilles de temps, des validations partielles et des taux. Sert à comparer l'ancien et le nouveau calcul (VOL-4 à
 * VOL-7).
 */
import type pg from 'pg';
import { remplirVolumetrie, type JeuVolumetrie } from './jeu-volumetrie.js';

/** Mercredi : des imputations du même mois et de la même semaine tombent de part et d'autre. */
export const LECTURE = '2027-01-20';

export async function remplirMesures(pool: pg.Pool): Promise<JeuVolumetrie> {
  const jeu = await remplirVolumetrie(pool, { projets: 20 });
  await pool.query(
    `INSERT INTO imputation (assignation_id, jour, charge)
     SELECT s.id, d::date, (1 + (s.id + extract(doy FROM d)::int) % 9) * 0.07
       FROM assignation s, generate_series('2026-12-21'::date, '2027-02-26'::date, interval '1 day') AS d
      WHERE extract(isodow FROM d) <= 5 AND (s.id + extract(doy FROM d)::int) % 4 <> 0`,
  );
  // Une semaine sur cinq sans feuille ; une feuille sur trois sans validation pour le projet.
  await pool.query(
    `INSERT INTO feuille_temps (ressource_id, lundi, statut)
     SELECT u.id, d::date, 'soumise'
       FROM utilisateur u, generate_series('2026-12-21'::date, '2027-02-22'::date, interval '7 days') AS d
      WHERE u.role = 'ressource' AND (u.id + extract(week FROM d)::int) % 5 <> 0`,
  );
  await pool.query(
    `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
     SELECT DISTINCT f.id, s.projet_id, $1::int, f.lundi + 7
       FROM feuille_temps f JOIN assignation s ON s.ressource_id = f.ressource_id
      WHERE (f.id + s.projet_id) % 3 <> 0`,
    [jeu.admin.id],
  );
  // Ressources par reste de l'identifiant : 0 taux propre qui change un mercredi ; 1 trou d'une semaine entre deux
  // périodes propres, sans équipe ; 2 taux propre court, puis repli sur l'équipe ; 3 aucun taux.
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO equipe (nom) VALUES ('Équipe à taux') RETURNING id`,
  );
  await pool.query(
    `INSERT INTO taux_equipe (equipe_id, debut, fin, montant)
     VALUES ($1, '2026-01-01', '2027-02-10', 410.55), ($1, '2027-02-11', NULL, 433.33)`,
    [rows[0]!.id],
  );
  await pool.query(
    `UPDATE utilisateur SET equipe_id = $1 WHERE role = 'ressource' AND id % 4 = 2`,
    [rows[0]!.id],
  );
  await pool.query(
    `INSERT INTO taux_journalier (utilisateur_id, debut, fin, montant)
     SELECT u.id, t.debut, t.fin, t.montant + u.id
       FROM utilisateur u
       JOIN (VALUES (0, '2026-01-01'::date, '2027-01-12'::date, 500.25), (0, '2027-01-13', NULL, 515.75),
                    (1, '2026-01-01', '2027-01-07', 480.10), (1, '2027-01-15', NULL, 499.99),
                    (2, '2027-01-05', '2027-01-26', 450.45)) AS t (reste, debut, fin, montant)
         ON u.id % 4 = t.reste
      WHERE u.role = 'ressource'`,
  );
  await pool.query('ANALYZE');
  return jeu;
}
