import { LIBELLES_DEFAUT } from '@planersource/engine';
import type { Db } from '../db/erreurs.js';
import { nomDans, TEXTES_FR, type CleServeur, type Textes } from '../langue/textes.js';
import { litTout } from '../droits/roles.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { lireWbsProjets } from '../planning/arbre-wbs.js';
import { projetsEcrits } from '../planning/feuilles.js';
import type { FiltreEquipe } from '../planning/plan-de-charge.js';
import { MAX_ID } from '../planning/identifiant.js';
import { lireOtpEffectifs } from '../planning/otp.js';
import type { Acteur } from '../planning/projets.js';
import { formaterDate, produireCsv, type Champ } from './csv.js';

const ENTETES: CleServeur[] = [
  'Ressource',
  'Équipe',
  'Semaine',
  'Statut',
  'Projet',
  'Activité',
  'Jour',
  'Charge',
];

const STATUTS: Record<string, CleServeur> = {
  brouillon: 'Brouillon',
  soumise: 'Soumise',
  validee: 'Validée',
  rejetee: 'Rejetée',
};

interface Ligne {
  ressource_id: number;
  ressource: string;
  equipe: string | null;
  lundi: string;
  statut: string | null;
  projet_id: number;
  code: string;
  projet_nom: string;
  activite_id: number;
  activite_nom: string;
  jour: string;
  charge: string;
}

/**
 * Export des imputations de la période (lot 6f, D-160 (4)) : administrateur et contrôleur de gestion (D-513), toutes ; chef de projet,
 * celles des projets où il écrit. Toutes feuilles, quel que soit le statut.
 */
export async function exporterImputations(
  db: Db,
  acteur: Acteur,
  du: string,
  au: string,
  filtre: FiltreEquipe,
  textes: Textes = TEXTES_FR,
  codeImputation: string = LIBELLES_DEFAUT.code_imputation,
): Promise<string> {
  // le code d'imputation vient en dernier : les colonnes d'avant gardent leur place (§12.2 point 9, D-526)
  const entetes = [...ENTETES.map((cle) => textes.t(cle)), codeImputation];
  if (filtre.genre === 'equipe' && filtre.id > MAX_ID) return produireCsv(entetes, []);
  const params: unknown[] = [du, au];
  const conditions: string[] = [];
  const ecrits = litTout(acteur.role) ? 'tous' : await projetsEcrits(db, acteur);
  if (ecrits !== 'tous') {
    params.push(ecrits);
    conditions.push(`p.id = ANY($${params.length}::int[])`);
  }
  if (filtre.genre === 'aucune') conditions.push('u.equipe_id IS NULL');
  if (filtre.genre === 'equipe') {
    params.push(filtre.id);
    conditions.push(`u.equipe_id = $${params.length}`);
  }
  const { rows } = await db.query<Ligne>(
    `SELECT u.id AS ressource_id, ${nomAffiche('u')} AS ressource, q.nom AS equipe,
            to_char(date_trunc('week', i.jour), 'YYYY-MM-DD') AS lundi, f.statut,
            p.id AS projet_id, p.code, p.nom AS projet_nom, e.id AS activite_id,
            e.nom AS activite_nom, to_char(i.jour, 'YYYY-MM-DD') AS jour, i.charge::text AS charge
       FROM imputation i
       JOIN assignation s ON s.id = i.assignation_id
       JOIN element e ON e.id = s.activite_id
       JOIN projet p ON p.id = e.projet_id
       JOIN utilisateur u ON u.id = s.ressource_id
       LEFT JOIN equipe q ON q.id = u.equipe_id
       LEFT JOIN feuille_temps f
         ON f.ressource_id = u.id AND f.lundi = date_trunc('week', i.jour)::date
      WHERE i.jour >= $1::date AND i.jour <= $2::date
        ${conditions.map((c) => `AND ${c}`).join(' ')}`,
    params,
  );

  // Rang dans l'ordre WBS (même calcul que Mes tâches, D-158 (2)), des seuls projets des lignes, en une requête
  // (SEC-46, D-412 (2)).
  const projets = [...new Set(rows.map((r) => r.projet_id))];
  const rang = await lireWbsProjets(db, projets);
  const otp = await lireOtpEffectifs(db, projets);
  const info = (r: Ligne) => rang.get(r.activite_id)!;
  const bas = (t: string) => t.toLowerCase();
  const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  rows.sort(
    (x, y) =>
      cmp(bas(x.ressource), bas(y.ressource)) ||
      x.ressource_id - y.ressource_id ||
      cmp(x.jour, y.jour) ||
      cmp(bas(x.code), bas(y.code)) ||
      x.projet_id - y.projet_id ||
      info(x).ordre - info(y).ordre,
  );
  const lignes: Champ[][] = rows.map((r) => [
    nomDans(r.ressource, textes),
    r.equipe ?? '',
    formaterDate(r.lundi),
    textes.t(STATUTS[r.statut ?? 'brouillon'] ?? 'Brouillon'),
    `${r.code} · ${r.projet_nom}`,
    `${info(r).wbs} ${r.activite_nom}`,
    formaterDate(r.jour),
    Number(r.charge),
    otp(r.activite_id) ?? '',
  ]);
  return produireCsv(entetes, lignes);
}
