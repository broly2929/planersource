import type { Db } from '../db/erreurs.js';

export type Entite =
  | 'projet'
  | 'affectation'
  | 'activite'
  | 'jalon'
  | 'dependance'
  | 'assignation'
  | 'calendrier'
  | 'taux'
  | 'taux_equipe'
  | 'absence'
  | 'utilisateur'
  | 'parametres'
  | 'efficacite'
  | 'situation'
  | 'champ_libre';

export const ENTITES: readonly Entite[] = [
  'projet',
  'affectation',
  'activite',
  'jalon',
  'dependance',
  'assignation',
  'calendrier',
  'taux',
  'taux_equipe',
  'absence',
  'utilisateur',
  'parametres',
  'efficacite',
  'situation',
  'champ_libre',
];

export type Objet = object;

export interface Entree {
  quand: string;
  utilisateur_id: number;
  entite: Entite;
  entite_id: number;
  operation: 'creation' | 'modification' | 'suppression';
  champ: string | null;
  ancienne_valeur: unknown;
  nouvelle_valeur: unknown;
}

/** Colonnes calculées par le moteur et valeurs hors historique (D-023, D-034) : jamais écrites. */
const EXCLUES: Partial<Record<Entite, readonly string[]>> = {
  activite: ['debut_planifie', 'fin_planifiee', 'drapeaux', 'est_parent'],
  jalon: ['date_planifiee'],
  calendrier: ['feries'],
};

function retenir(entite: Entite, objet: Objet): Record<string, unknown> {
  const exclues = EXCLUES[entite] ?? [];
  return Object.fromEntries(Object.entries(objet).filter(([cle]) => !exclues.includes(cle)));
}

export interface Ecriture {
  utilisateurId: number;
  entite: Entite;
  /** État avant l'écriture ; null pour une création. */
  avant: (Objet & { id: number }) | null;
  /** État après l'écriture ; null pour une suppression. */
  apres: (Objet & { id: number }) | null;
  /** Projet concerné ; absent pour un calendrier et un taux (D-225). */
  projetId?: number | undefined;
}

const json = (valeur: unknown): string | null =>
  valeur === null || valeur === undefined ? null : JSON.stringify(valeur);

/**
 * Seule fonction qui écrit l'historique. À appeler dans la transaction de l'écriture, après elle :
 * une écriture refusée n'écrit rien, et l'entrée disparaît avec la transaction. Création : objet
 * complet ; suppression : objet complet ; modification : une entrée par champ réellement modifié.
 */
export async function enregistrer(db: Db, e: Ecriture): Promise<void> {
  const objet = e.apres ?? e.avant;
  if (!objet) return;
  const base = [e.utilisateurId, e.entite, objet.id, e.projetId ?? null];
  const inserer = (
    operation: Entree['operation'],
    champ: string | null,
    ancienne: unknown,
    nouvelle: unknown,
  ) =>
    db.query(
      `INSERT INTO historique (utilisateur_id, entite, entite_id, projet_id, operation, champ,
                               ancienne_valeur, nouvelle_valeur)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
      [...base, operation, champ, json(ancienne), json(nouvelle)],
    );
  if (!e.avant) return void (await inserer('creation', null, null, retenir(e.entite, e.apres!)));
  if (!e.apres) return void (await inserer('suppression', null, retenir(e.entite, e.avant), null));
  const avant = retenir(e.entite, e.avant);
  const apres = retenir(e.entite, e.apres);
  for (const champ of Object.keys(apres).sort()) {
    if (json(avant[champ]) !== json(apres[champ])) {
      await inserer('modification', champ, avant[champ] ?? null, apres[champ]);
    }
  }
}

/** Verrou de ligne : l'état « avant » lu ensuite est celui que la modification remplace. */
export async function verrouiller(
  db: Db,
  table: 'projet' | 'affectation_projet' | 'element' | 'dependance' | 'assignation' | 'calendrier',
  id: number,
): Promise<void> {
  await db.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
}

const COLONNES = `quand, utilisateur_id, entite, entite_id, operation, champ,
  ancienne_valeur, nouvelle_valeur`;

/** Champs financiers historisés d'un projet (D-274, SEC-2) : cachés à qui ne voit pas les finances. */
const CHAMPS_FINANCIERS: readonly string[] = ['charge_vendue'];

function sansChamps(valeur: unknown, champs: readonly string[]): unknown {
  if (valeur === null || typeof valeur !== 'object' || Array.isArray(valeur)) return valeur;
  return Object.fromEntries(Object.entries(valeur).filter(([cle]) => !champs.includes(cle)));
}

/** Retire les lignes de modification d'un champ financier et la clé financière des créations et suppressions. */
export function masquerFinances(entrees: Entree[]): Entree[] {
  return masquerChamps(entrees, CHAMPS_FINANCIERS);
}

/** Champs de la date client (D-149), réservés à qui écrit sur le projet (D-433 point 5, SEC-145). */
const CHAMPS_CLIENT: readonly string[] = ['date_client'];

/** Retire les lignes de modification des `champs` et ces clés des créations et suppressions. */
function masquerChamps(entrees: Entree[], champs: readonly string[]): Entree[] {
  return entrees
    .filter((e) => !(e.operation === 'modification' && champs.includes(e.champ ?? '')))
    .map((e) =>
      e.operation === 'modification'
        ? e
        : {
            ...e,
            ancienne_valeur: sansChamps(e.ancienne_valeur, champs),
            nouvelle_valeur: sansChamps(e.nouvelle_valeur, champs),
          },
    );
}

/**
 * Du plus récent au plus ancien ; `finances` faux : sans les champs financiers (D-274) ; `client` faux : sans la date
 * client (D-433, SEC-145).
 */
export async function lireHistoriqueProjet(
  db: Db,
  projetId: number,
  finances = true,
  client = true,
): Promise<Entree[]> {
  const { rows } = await db.query<Entree>(
    `SELECT ${COLONNES} FROM historique WHERE projet_id = $1 ORDER BY quand DESC, id DESC`,
    [projetId],
  );
  const vues = finances ? rows : masquerFinances(rows);
  return client ? vues : masquerChamps(vues, CHAMPS_CLIENT);
}

/** Historique transversal, filtré par entité si demandé. Du plus récent au plus ancien. */
export async function lireHistorique(db: Db, entite?: Entite): Promise<Entree[]> {
  const { rows } = await db.query<Entree>(
    `SELECT ${COLONNES} FROM historique WHERE $1::text IS NULL OR entite = $1
      ORDER BY quand DESC, id DESC`,
    [entite ?? null],
  );
  return rows;
}
