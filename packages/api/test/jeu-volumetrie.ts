/**
 * Jeu de volumétrie (lot rapidite-1, D-412) : un gros jeu écrit directement en SQL, déterministe (aucun hasard),
 * sur une base `_test` déjà migrée. Sert au script de mesure (`scripts/volumetrie.ts`) et aux tests qui comparent
 * l'ancien et le nouveau calcul du WBS (VOL-1). Valeurs et raison : docs/decisions.md, D-412.
 *
 * Par défaut : 200 projets (180 racines, 20 sous-projets), 50 activités et 2 jalons par projet (10 000 activités),
 * arbre à trois niveaux, une activité étalée par projet (bornes « Début » et « Fin »), 41 dépendances par projet,
 * 199 dépendances qui chaînent les projets (un seul ensemble relié) et 100 de plus entre projets, 50 ressources
 * (5 par projet), une assignation par activité feuille (8 000), 5 jours de travail planifié par assignation sur
 * l'année 2027 (40 000 lignes), une priorité différente de 500 sur une feuille sur dix, avec historique une fois
 * sur deux.
 */
import argon2 from 'argon2';
import type pg from 'pg';

export interface OptionsVolumetrie {
  projets?: number;
  /** Mot de passe de tous les comptes du jeu (aucun compte existant n'est touché). */
  motDePasse?: string;
}

export interface JeuVolumetrie {
  projets: number[];
  admin: { email: string; id: number };
  ressource: { email: string; id: number };
  /** Projet du milieu de la chaîne, ses feuilles dans l'ordre WBS (pour les écritures mesurées). */
  projetMesure: number;
  feuillesMesure: number[];
  groupesMesure: number[];
}

const GROUPES = 5;
const RESSOURCES = 50;
const PAR_PROJET = 5;
const CHEFS = 5;

/** Jours ouvrés (lundi à vendredi) de 2027, à partir du lundi 04/01/2027. */
function joursOuvres2027(): string[] {
  const jours: string[] = [];
  for (let t = Date.UTC(2027, 0, 4); t < Date.UTC(2028, 0, 1); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) jours.push(d.toISOString().slice(0, 10));
  }
  return jours;
}

async function inserer(
  db: pg.Pool | pg.PoolClient,
  table: string,
  colonnes: string[],
  types: string[],
  lignes: unknown[][],
): Promise<void> {
  const TRANCHE = 5000;
  for (let i = 0; i < lignes.length; i += TRANCHE) {
    const tranche = lignes.slice(i, i + TRANCHE);
    const tableaux = colonnes.map((_, c) => tranche.map((l) => l[c]));
    const params = types.map((t, c) => `$${c + 1}::${t}[]`).join(', ');
    await db.query(
      `INSERT INTO ${table} (${colonnes.join(', ')}) SELECT * FROM unnest(${params})`,
      tableaux,
    );
  }
}

/** Remplit la base (déjà migrée, sans projet) et renvoie les identifiants utiles aux mesures. */
export async function remplirVolumetrie(
  pool: pg.Pool,
  options: OptionsVolumetrie = {},
): Promise<JeuVolumetrie> {
  const nbProjets = options.projets ?? 200;
  const hash = await argon2.hash(options.motDePasse ?? 'volumetrie-mot-de-passe');
  const jours = joursOuvres2027();
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const utilisateur = async (email: string, nom: string, role: string, ressource: boolean) =>
      (
        await db.query<{ id: number }>(
          `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
           VALUES ($1, $2, $3, $4, $5, 1, true) RETURNING id`,
          [nom, email, hash, role, ressource],
        )
      ).rows[0]!.id;
    const admin = await utilisateur(
      'vol-admin@volumetrie.test',
      'Vol Admin',
      'administrateur',
      false,
    );
    const chefs: number[] = [];
    for (let c = 1; c <= CHEFS; c += 1) {
      chefs.push(
        await utilisateur(`vol-chef-${c}@volumetrie.test`, `Vol Chef ${c}`, 'chef_de_projet', true),
      );
    }
    const ressources: number[] = [];
    for (let r = 1; r <= RESSOURCES; r += 1) {
      const n = String(r).padStart(2, '0');
      ressources.push(
        await utilisateur(`vol-res-${n}@volumetrie.test`, `Vol Ressource ${n}`, 'ressource', true),
      );
    }

    // Projets : les 20 derniers sont sous-projets des 20 premiers (ordre de projet à plusieurs niveaux).
    const projets: number[] = [];
    const nbSous = Math.min(20, Math.floor(nbProjets / 10));
    for (let i = 0; i < nbProjets; i += 1) {
      const parent = i >= nbProjets - nbSous ? projets[i - (nbProjets - nbSous)]! : null;
      const code = `VOL-${String(i + 1).padStart(3, '0')}`;
      projets.push(
        (
          await db.query<{ id: number }>(
            `INSERT INTO projet (code, nom, parent_id, chef_id, date_debut, cree_le)
             VALUES ($1, $2, $3, $4, '2027-01-04', '2026-12-01T09:00:00Z') RETURNING id`,
            [code, `Projet volumétrie ${i + 1}`, parent, chefs[i % CHEFS]],
          )
        ).rows[0]!.id,
      );
    }

    // Identifiants des éléments fixés ici (séquence remise à la fin).
    let prochain =
      ((await db.query<{ m: number }>('SELECT coalesce(max(id), 0) AS m FROM element')).rows[0]!
        .m as number) + 1;
    const elements: unknown[][] = []; // id, projet_id, type, parent_id, rang, nom
    const activites: unknown[][] = []; // id, mode, priorite, debut_planifie, fin_planifiee
    const jalons: unknown[][] = []; // id, date_planifiee
    const dependances: unknown[][] = []; // projet_id, predecesseur_id, successeur_id
    const affectations: unknown[][] = []; // projet_id, ressource_id
    const assignations: unknown[][] = []; // id, activite_id, projet_id, ressource_id, charge
    const travail: unknown[][] = []; // assignation_id, jour, charge
    const historique: unknown[][] = []; // utilisateur_id, entite_id, projet_id, ancienne, nouvelle
    const etalees: unknown[][] = []; // id, apres, avant
    const debutParProjet: number[] = [];
    const finParProjet: number[] = [];
    const feuillesParProjet: number[][] = [];
    const groupesParProjet: number[][] = [];
    let assignationId = 1;
    let numeroFeuille = 0;

    projets.forEach((projetId, i) => {
      const equipe = Array.from(
        { length: PAR_PROJET },
        (_, k) => ressources[(i * PAR_PROJET + k) % RESSOURCES]!,
      );
      for (const r of equipe) affectations.push([projetId, r]);
      const element = (type: string, parent: number | null, rang: number, nom: string): number => {
        const id = prochain;
        prochain += 1;
        elements.push([id, projetId, type, parent, rang, nom]);
        return id;
      };
      const debut = element('jalon', null, 1, 'Début');
      jalons.push([debut, jours[0]]);
      const feuilles: number[] = [];
      const groupes: number[] = [];
      const enchainer = (de: number, vers: number) => dependances.push([projetId, de, vers]);
      const feuille = (parent: number, rang: number, nom: string): number => {
        const id = element('activite', parent, rang, nom);
        const n = numeroFeuille;
        numeroFeuille += 1;
        const premier = (i * 3 + feuilles.length * 6) % (jours.length - 5);
        const priorite = n % 10 === 0 ? 100 + ((n / 10) % 9) * 100 : 500;
        activites.push([id, 'ASAP', priorite, jours[premier], jours[premier + 4]]);
        if (priorite !== 500 && n % 20 === 0) historique.push([admin, id, projetId, 500, priorite]);
        const ressource = equipe[feuilles.length % PAR_PROJET]!;
        assignations.push([assignationId, id, projetId, ressource, 2]);
        for (let j = 0; j < 5; j += 1) travail.push([assignationId, jours[premier + j], 0.4]);
        assignationId += 1;
        feuilles.push(id);
        return id;
      };
      let precedentGroupe: number | null = null;
      for (let g = 0; g < GROUPES; g += 1) {
        const groupe = element('activite', null, g + 2, `Lot ${g + 1}`);
        groupes.push(groupe);
        const sous = element('activite', groupe, 1, `Sous-lot ${g + 1}`);
        const chaine: number[] = [];
        for (let k = 0; k < 4; k += 1)
          chaine.push(feuille(sous, k + 1, `Tâche ${g + 1}.1.${k + 1}`));
        for (let k = 0; k < 4; k += 1)
          chaine.push(feuille(groupe, k + 2, `Tâche ${g + 1}.${k + 2}`));
        for (let k = 1; k < chaine.length; k += 1) enchainer(chaine[k - 1]!, chaine[k]!);
        const dates = activites.slice(activites.length - 8);
        const premiere = dates.map((a) => a[3] as string).sort()[0];
        const derniere = dates
          .map((a) => a[4] as string)
          .sort()
          .at(-1);
        activites.push(
          [groupe, 'ASAP', 500, premiere, derniere],
          [sous, 'ASAP', 500, premiere, derniere],
        );
        if (precedentGroupe === null) enchainer(debut, groupe);
        else enchainer(precedentGroupe, groupe);
        precedentGroupe = groupe;
      }
      const fin = element('jalon', null, GROUPES + 2, 'Fin');
      jalons.push([fin, jours[jours.length - 1]]);
      // G4 → Fin (et non G5 → Fin) : l'activité étalée de G5 a « Fin » pour borne « Avant », sans cycle.
      enchainer(groupes[GROUPES - 2]!, fin);
      const etalee = feuilles[feuilles.length - 1]!;
      etalees.push([etalee, debut, fin]);
      debutParProjet.push(debut);
      finParProjet.push(fin);
      feuillesParProjet.push(feuilles);
      groupesParProjet.push(groupes);
    });
    // Dépendances entre projets : Fin(i) → Début(i+1) (un seul ensemble relié), puis 100 liens vers l'avant.
    for (let i = 0; i + 1 < projets.length; i += 1) {
      dependances.push([projets[i + 1], finParProjet[i], debutParProjet[i + 1]]);
    }
    for (let k = 0; k < Math.min(100, projets.length - 1); k += 1) {
      const i = (k * 7) % (projets.length - 1);
      const j = Math.min(projets.length - 1, i + 1 + (k % 5));
      dependances.push([
        projets[j],
        feuillesParProjet[i]![(k * 3) % 39]!,
        feuillesParProjet[j]![(k * 5) % 39]!,
      ]);
    }

    // Écriture : niveaux dans l'ordre (le parent existe avant l'enfant).
    const niveau0 = elements.filter((e) => e[3] === null);
    const ids0 = new Set(niveau0.map((e) => e[0]));
    const niveau1 = elements.filter((e) => e[3] !== null && ids0.has(e[3]));
    const ids1 = new Set(niveau1.map((e) => e[0]));
    const niveau2 = elements.filter((e) => e[3] !== null && ids1.has(e[3]));
    for (const n of [niveau0, niveau1, niveau2]) {
      await inserer(
        db,
        'element',
        ['id', 'projet_id', 'type', 'parent_id', 'rang', 'nom'],
        ['int', 'int', 'text', 'int', 'int', 'text'],
        n,
      );
    }
    await db.query("SELECT setval('element_id_seq', $1)", [prochain - 1]);
    await inserer(
      db,
      'activite',
      ['id', 'mode', 'priorite', 'debut_planifie', 'fin_planifiee'],
      ['int', 'text', 'int', 'date', 'date'],
      activites,
    );
    await inserer(db, 'jalon', ['id', 'date_planifiee'], ['int', 'date'], jalons);
    for (const [id, apres, avant] of etalees) {
      await db.query(
        `UPDATE activite SET mode = 'ETAL', borne_apres_id = $2, borne_avant_id = $3 WHERE id = $1`,
        [id, apres, avant],
      );
    }
    await inserer(
      db,
      'dependance',
      ['projet_id', 'predecesseur_id', 'successeur_id'],
      ['int', 'int', 'int'],
      dependances,
    );
    await inserer(
      db,
      'affectation_projet',
      ['projet_id', 'ressource_id'],
      ['int', 'int'],
      affectations,
    );
    await inserer(
      db,
      'assignation',
      ['id', 'activite_id', 'projet_id', 'ressource_id', 'charge_assignee', 'reste_a_faire'],
      ['int', 'int', 'int', 'int', 'numeric', 'numeric'],
      assignations.map((a) => [a[0], a[1], a[2], a[3], a[4], a[4]]),
    );
    await db.query("SELECT setval('assignation_id_seq', $1)", [assignationId - 1]);
    await inserer(
      db,
      'travail_planifie',
      ['assignation_id', 'jour', 'charge'],
      ['int', 'date', 'numeric'],
      travail,
    );
    await inserer(
      db,
      'historique',
      [
        'quand',
        'utilisateur_id',
        'entite',
        'entite_id',
        'projet_id',
        'operation',
        'champ',
        'ancienne_valeur',
        'nouvelle_valeur',
      ],
      ['timestamptz', 'int', 'text', 'int', 'int', 'text', 'text', 'jsonb', 'jsonb'],
      historique.map((h, k) => [
        `2027-03-01T10:${String(k % 60).padStart(2, '0')}:00Z`,
        h[0],
        'activite',
        h[1],
        h[2],
        'modification',
        'priorite',
        JSON.stringify(h[3]),
        JSON.stringify(h[4]),
      ]),
    );
    await db.query('COMMIT');
    await db.query('ANALYZE');
    const milieu = Math.floor(projets.length / 2);
    return {
      projets,
      admin: { email: 'vol-admin@volumetrie.test', id: admin },
      ressource: { email: 'vol-res-01@volumetrie.test', id: ressources[0]! },
      projetMesure: projets[milieu]!,
      feuillesMesure: feuillesParProjet[milieu]!,
      groupesMesure: groupesParProjet[milieu]!,
    };
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

/** Relit les identifiants d'un jeu déjà rempli (option `--reprendre` du script de mesure). */
export async function relireVolumetrie(pool: pg.Pool): Promise<JeuVolumetrie> {
  const projets = (
    await pool.query<{ id: number }>("SELECT id FROM projet WHERE code LIKE 'VOL-%' ORDER BY code")
  ).rows.map((r) => r.id);
  const compte = async (email: string) =>
    (await pool.query<{ id: number }>('SELECT id FROM utilisateur WHERE email = $1', [email]))
      .rows[0]!.id;
  const projetMesure = projets[Math.floor(projets.length / 2)]!;
  const feuillesMesure = (
    await pool.query<{ id: number }>(
      `SELECT e.id FROM element e JOIN activite a ON a.id = e.id
        WHERE e.projet_id = $1 AND NOT EXISTS (SELECT 1 FROM element x WHERE x.parent_id = e.id)
        ORDER BY e.id`,
      [projetMesure],
    )
  ).rows.map((r) => r.id);
  const groupesMesure = (
    await pool.query<{ id: number }>(
      `SELECT id FROM element WHERE projet_id = $1 AND parent_id IS NULL AND type = 'activite' ORDER BY id`,
      [projetMesure],
    )
  ).rows.map((r) => r.id);
  return {
    projets,
    admin: { email: 'vol-admin@volumetrie.test', id: await compte('vol-admin@volumetrie.test') },
    ressource: {
      email: 'vol-res-01@volumetrie.test',
      id: await compte('vol-res-01@volumetrie.test'),
    },
    projetMesure,
    feuillesMesure,
    groupesMesure,
  };
}
