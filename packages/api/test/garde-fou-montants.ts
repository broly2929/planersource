import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

/*
 * Lot droits-matrice (D-395), détecteur du garde-fou des montants (GFM-1, GFM-2). Sur le modèle du garde-fou des
 * couleurs (SMB-2) : relevé statique du source de packages/api/src, sans exécution.
 *
 * Règle : la visibilité des montants (coût, taux en euros, vendu, marge, montant) d'un projet est décidée par une
 * seule fonction, `voitMontants`, de `droits/montants.ts` (SPEC §2 « Matrice des droits (D-395) »). Un module qui
 * produit une clé de montant importe une fonction de ce module et l'appelle, sauf s'il est un module pur de calcul
 * (liste blanche de `garde-fou-montants.test.ts`). Un module de route qui importe un producteur de la liste blanche
 * l'appelle aussi.
 */

/** Module de la fonction unique, relatif à packages/api/src. */
export const MODULE_MONTANTS = 'droits/montants.ts';

/** Clés de montant : objet, type ou déstructuration (`cle:`), jamais le `::` d'un transtypage SQL. */
const CLES =
  'cout|cout_planifie|cout_impute|cout_reel|taux_manquant|charge_vendue|marge|montant|realise_cout|realise_non_valide_cout|reste_cout|terminaison_cout|taux_du_jour|vendu';
const CLE_OBJET = new RegExp(`(?<![\\w.$])(?:${CLES})\\??\\s*:(?!:)`);
/** Nom de clé écrit en chaîne (liste de champs, `in`, indexation) ; `'cout'` seul est le nom d'un mode d'affichage. */
const CLE_CHAINE =
  /['"`](?:cout_planifie|cout_impute|cout_reel|taux_manquant|charge_vendue|marge|montant|realise_cout|realise_non_valide_cout|reste_cout|terminaison_cout|taux_du_jour)['"`]/;

/** Source sans commentaires (les commentaires citent les clés). */
export function sansCommentaires(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** En-tête de colonne CSV à montant (export des coûts, d'un arrêté) : « Coût… », « Vendu… », « Marge… », « (€) ». */
const ENTETE_CSV = /['"`](?:Coût|Vendu|Marge)[^'"`\n]*['"`]|\(€\)/;

/** Vrai si le module produit une clé de montant ou un en-tête CSV à montant. */
export function produitMontant(source: string): boolean {
  const s = sansCommentaires(source);
  return CLE_OBJET.test(s) || CLE_CHAINE.test(s) || ENTETE_CSV.test(s);
}

/** Modules qui répondent à un utilisateur : routes et exports CSV. */
const repond = (chemin: string): boolean =>
  chemin.startsWith('routes/') || chemin.startsWith('export/');

/** Chemins relatifs (à `src`, séparateur `/`) des modules importés par un source, `.ts` au lieu de `.js`. */
export function importsRelatifs(source: string, chemin: string): string[] {
  const dossier = posix.dirname(chemin);
  return [...source.matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)].map((m) =>
    posix.normalize(posix.join(dossier, m[1]!.replace(/\.js$/, '.ts'))),
  );
}

/**
 * Vrai si le source importe une fonction du module des montants et l'emploie hors de l'import : appel, ou passage
 * comme `preHandler` (la route l'appelle à chaque requête).
 */
export function appelleMontants(source: string, chemin: string): boolean {
  const s = sansCommentaires(source);
  const dossier = posix.dirname(chemin);
  for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s+'(\.{1,2}\/[^']+)'/g)) {
    const cible = posix.normalize(posix.join(dossier, m[2]!.replace(/\.js$/, '.ts')));
    if (cible !== MODULE_MONTANTS) continue;
    const noms = m[1]!
      .split(',')
      .map((n) => n.trim().replace(/^type\s+/, ''))
      .filter((n) => n !== '' && /^\w+$/.test(n));
    const reste = s.replace(m[0], '');
    if (noms.some((n) => new RegExp(`(?<![\\w.$])${n}(?![\\w$])`).test(reste))) return true;
  }
  return false;
}

/**
 * Fonctions qui décident de la visibilité des finances, définies dans un source : nom en `voit`, `role`, `require`,
 * `projets`, `ids` ou `peut`, suivi de `Finances` ou `Montants` (`voitFinances`, `projetsSousFinances`…). Les
 * fonctions qui appliquent une décision reçue en paramètre (`masquerFinances`) n'en sont pas.
 */
export function fonctionsDeVisibilite(source: string): string[] {
  const s = sansCommentaires(source);
  return [
    ...s.matchAll(
      /(?:function\s+|(?:const|let)\s+)((?:voit|role|require|projets|ids|peut)\w*(?:Finances|Montants)\w*)\s*(?:=\s*(?:async\s*)?\(|\(|<)/g,
    ),
  ].map((m) => m[1]!);
}

/** Fonctions exportées du module des montants qui n'appellent pas `voitMontants` (sauf `voitMontants` elle-même). */
export function exportsSansVoitMontants(source: string): string[] {
  const s = sansCommentaires(source);
  const blocs = s.split(/(?=export\s+(?:async\s+)?function\s+)/);
  const fautes: string[] = [];
  for (const b of blocs) {
    const m = /^export\s+(?:async\s+)?function\s+(\w+)/.exec(b);
    if (!m || m[1] === 'voitMontants') continue;
    if (!/(?<![\w.$])voitMontants\s*\(/.test(b.replace(m[0], ''))) fautes.push(m[1]!);
  }
  return fautes;
}

export interface Module {
  /** Chemin relatif à `src`, séparateur `/`. */
  chemin: string;
  source: string;
}

/**
 * Fautes du garde-fou sur un ensemble de modules. `blanche` : modules purs de calcul ; `routesSansMontant` : modules
 * de route qui importent un producteur sans renvoyer de montant.
 */
export function fautesGardeFou(
  modules: Module[],
  blanche: ReadonlySet<string>,
  routesSansMontant: ReadonlySet<string>,
): string[] {
  const fautes: string[] = [];
  const producteurs = new Set(
    modules
      .filter((m) => m.chemin !== MODULE_MONTANTS && produitMontant(m.source))
      .map((m) => m.chemin),
  );
  for (const m of modules) {
    if (m.chemin === MODULE_MONTANTS) {
      for (const f of exportsSansVoitMontants(m.source)) {
        fautes.push(`${m.chemin} : ${f} n'appelle pas voitMontants`);
      }
      continue;
    }
    for (const f of fonctionsDeVisibilite(m.source)) {
      fautes.push(`${m.chemin} : fonction de visibilité ${f} hors de ${MODULE_MONTANTS}`);
    }
    if (
      producteurs.has(m.chemin) &&
      !blanche.has(m.chemin) &&
      !appelleMontants(m.source, m.chemin)
    ) {
      fautes.push(`${m.chemin} : clé de montant sans appel à ${MODULE_MONTANTS}`);
    }
    if (
      repond(m.chemin) &&
      !routesSansMontant.has(m.chemin) &&
      !producteurs.has(m.chemin) &&
      // Un producteur hors liste blanche appelle lui-même la fonction unique ; un producteur de la liste blanche
      // reçoit la décision de son appelant.
      importsRelatifs(m.source, m.chemin).some((i) => producteurs.has(i) && blanche.has(i)) &&
      !appelleMontants(m.source, m.chemin)
    ) {
      fautes.push(
        `${m.chemin} : route qui importe un producteur de montants sans appel à ${MODULE_MONTANTS}`,
      );
    }
  }
  return fautes;
}

/** Modules `.ts` de `src`. */
export function lireModules(src: string): Module[] {
  const fichiers = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? fichiers(p) : /\.ts$/.test(f) ? [p] : [];
    });
  return fichiers(src).map((p) => ({
    chemin: relative(src, p).split(sep).join('/'),
    source: readFileSync(p, 'utf8'),
  }));
}
