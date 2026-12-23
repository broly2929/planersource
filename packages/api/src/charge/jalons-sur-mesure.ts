/**
 * Découpage du Pilotage sur mesure par jalon et par maturité (SPEC §12.8 point 14, D-510) : lecture des jalons datés et
 * intervalles de jours de chaque projet.
 */
import type { Db } from '../db/erreurs.js';
import { lireArbreWbs } from '../planning/arbre-wbs.js';
import { maturiteDe } from './sur-mesure.js';

export interface Jalon {
  projet_id: number;
  nom: string;
  /** Date planifiée, à défaut validée. */
  date: string;
}

export interface JalonsProjets {
  /** Parent de chaque projet hors modèles. */
  parents: Map<number, number | null>;
  /** Jalons datés par projet, par date puis dans l'ordre du planning. */
  jalons: Map<number, Jalon[]>;
}

/** Jalons datés de tous les projets hors modèles. */
export async function lireJalonsProjets(db: Db): Promise<JalonsProjets> {
  const { rows: projets } = await db.query<{ id: number; parent_id: number | null }>(
    'SELECT id, parent_id FROM projet WHERE NOT est_modele',
  );
  const { rows } = await db.query<Jalon & { id: number }>(
    `SELECT e.id, e.projet_id, e.nom, COALESCE(j.date_planifiee, j.date_validee) AS date
       FROM jalon j JOIN element e ON e.id = j.id JOIN projet p ON p.id = e.projet_id
      WHERE NOT p.est_modele AND COALESCE(j.date_planifiee, j.date_validee) IS NOT NULL`,
  );
  const ordre = new Map(
    (await lireArbreWbs(db, [...new Set(rows.map((r) => r.projet_id))])).map((e, i) => [
      e.element_id,
      i,
    ]),
  );
  rows.sort((a, b) =>
    a.date === b.date ? ordre.get(a.id)! - ordre.get(b.id)! : a.date < b.date ? -1 : 1,
  );
  const jalons = new Map<number, Jalon[]>();
  for (const { projet_id, nom, date } of rows) {
    const liste = jalons.get(projet_id) ?? [];
    liste.push({ projet_id, nom, date });
    jalons.set(projet_id, liste);
  }
  return { parents: new Map(projets.map((p) => [p.id, p.parent_id])), jalons };
}

/** Écriture retenue de textes qui ne diffèrent que par la casse (point 13) : la première dans l'ordre des caractères. */
function retenir(ecritures: Map<string, string>, texte: string): string {
  const cle = texte.toLowerCase();
  const garde = ecritures.get(cle);
  if (garde === undefined || texte < garde) ecritures.set(cle, texte);
  return cle;
}

/** Maturités proposées à l'écran : toutes, ou celles d'un projet, de ses sous-projets et de ses parents. */
export function maturites({ parents, jalons }: JalonsProjets, projet?: number): string[] {
  const ancetres = new Set<number>();
  for (let p: number | null = projet ?? null; p !== null; p = parents.get(p) ?? null)
    ancetres.add(p);
  const concerne = (id: number): boolean => {
    if (projet === undefined || ancetres.has(id)) return true;
    for (let p: number | null = id; p !== null; p = parents.get(p) ?? null) {
      if (p === projet) return true;
    }
    return false;
  };
  const ecritures = new Map<string, string>();
  for (const [id, liste] of jalons) {
    if (!concerne(id)) continue;
    for (const j of liste) {
      const m = maturiteDe(j.nom);
      if (m !== '') retenir(ecritures, m);
    }
  }
  return [...ecritures].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, texte]) => texte);
}

/** Jours d'un projet, `apres` exclu et `jusqua` compris (null : sans borne), qui vont à la colonne `cle`. */
export interface Intervalle {
  projet_id: number;
  apres: string | null;
  jusqua: string | null;
  cle: string;
}

/**
 * Intervalles de chaque projet et colonnes du découpage. Un projet sans jalon qui compte prend ceux de son plus proche
 * parent qui en a ; sans aucun, il n'a pas d'intervalle. `filtre` : maturités retenues, les autres jalons sont ignorés.
 */
export function decouperJalons(
  { parents, jalons }: JalonsProjets,
  decoupage: 'jalon' | 'maturite',
  filtre: readonly string[] | undefined,
): { intervalles: Intervalle[]; colonnes: Map<string, { libelle: string; date: string }> } {
  const retenues = filtre && new Set(filtre.map((m) => m.toLowerCase()));
  const ecritures = new Map<string, string>();
  const dates = new Map<string, string>();
  const propres = new Map<number, { cle: string; date: string }[]>();
  for (const [id, liste] of jalons) {
    const noms = new Set(liste.map((j) => j.nom.toLowerCase()));
    // Dernier numéro donné à chaque nom : la recherche reprend là, sans repartir de 2 (SEC-192).
    const numeros = new Map<string, number>();
    const comptes = liste.flatMap((j) => {
      const maturite = maturiteDe(j.nom);
      if (retenues && !retenues.has(maturite.toLowerCase())) return [];
      let texte = maturite;
      if (decoupage === 'jalon') {
        // Nom déjà vu dans le projet : premier numéro libre, sans prendre le nom d'un autre jalon.
        const nom = j.nom.toLowerCase();
        let n = (numeros.get(nom) ?? 0) + 1;
        if (n > 1) while (noms.has(`${nom} (${n})`)) n += 1;
        numeros.set(nom, n);
        texte = n === 1 ? j.nom : `${j.nom} (${n})`;
      }
      const cle = retenir(ecritures, texte);
      if (!(dates.get(cle)! <= j.date)) dates.set(cle, j.date);
      return [{ cle, date: j.date }];
    });
    if (comptes.length > 0) propres.set(id, comptes);
  }
  const intervalles: Intervalle[] = [];
  for (const projet_id of parents.keys()) {
    let source: number | null = projet_id;
    while (source !== null && !propres.has(source)) source = parents.get(source) ?? null;
    if (source === null) continue;
    let apres: string | null = null;
    for (const { cle, date } of propres.get(source)!) {
      // À date égale, le premier du planning a déjà pris ces jours.
      if (date === apres) continue;
      intervalles.push({ projet_id, apres, jusqua: date, cle: `j:${cle}` });
      apres = date;
    }
    intervalles.push({ projet_id, apres, jusqua: null, cle: 'apres' });
  }
  return {
    intervalles,
    colonnes: new Map(
      [...ecritures].map(([cle, libelle]) => [`j:${cle}`, { libelle, date: dates.get(cle)! }]),
    ),
  };
}
