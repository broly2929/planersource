/**
 * Enregistrement d'un arrêté (SPEC §12.7 points 11 et 12, D-341) : photo figée du périmètre de l'auteur à la date
 * d'arrêté A. Tout est copié (aucune clé étrangère hors `arrete`) ; le contenu est lu en un seul instantané
 * (REPEATABLE READ sous verrou, comme D-325). Les mesures sont celles de `charge/mesures.ts` (lecture = A).
 */
import type pg from 'pg';
import { nomAffiche } from '../db/utilisateurs.js';
import { transactionSerialisee } from '../db/transaction.js';
import type { Db } from '../db/erreurs.js';
import { lireArbreWbs, lireDisponibles } from '../charge/donnees.js';
import { coupuresDe, lireCumulsProjets } from '../charge/lecture-mesures.js';
import { mesurerPaire, valoriserPaire } from '../charge/mesures.js';
import type { ResumeArrete } from '../charge/arrete-entrees.js';
import { lireOtpActivitesProjets, lireOtpProjets } from '../planning/otp.js';
import type { Acteur } from '../planning/projets.js';
import { projetsAMontants } from '../droits/montants.js';
import { lireTauxRessources, resoudreTaux, type TauxRessource } from '../planning/taux.js';

export type ResultatEnregistrement =
  { resume: ResumeArrete } | { code: 'nom_existant' | 'aucun_projet' | 'plafond_arretes' };

/** Plafond d'arrêtés par auteur (SEC-71, D-410 (5)) : choix à ratifier, borne la croissance de la base. */
export const PLAFOND_ARRETES = 100;

/** Mois consécutifs AAAA-MM de `premier` à `dernier` inclus. */
export function moisDe(premier: string, dernier: string): string[] {
  const debut = Number(premier.slice(0, 4)) * 12 + Number(premier.slice(5, 7)) - 1;
  const fin = Number(dernier.slice(0, 4)) * 12 + Number(dernier.slice(5, 7)) - 1;
  return Array.from({ length: fin - debut + 1 }, (_, i) => {
    const t = debut + i;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
  });
}

/** Mois décalé de `n` mois. */
function decaler(mois: string, n: number): string {
  const t = Number(mois.slice(0, 4)) * 12 + Number(mois.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const plusTard = (a: string, b: string): string => (a > b ? a : b);

export interface LigneCopiee {
  ressource_id: number;
  projet_id: number;
  element_id: number;
  mois: string;
  realise: number;
  realise_non_valide: number;
  reste: number;
  realise_cout: number;
  realise_non_valide_cout: number;
  reste_cout: number;
  cout: number;
  taux_manquant: boolean;
}

/**
 * Lignes d'un bilan (point 11) : une par paire et par mois non nul des `projets`, sur toute la vie, à la date de
 * `lecture`. Sert à l'enregistrement et à la comparaison avec le direct (point 52, D-522). `projets` renvoyés : ceux
 * qui portent du travail.
 */
export async function lireLignesBilan(
  db: Db,
  projets: number[],
  lecture: string,
): Promise<{ lignes: LigneCopiee[]; taux: Map<number, TauxRessource>; projets: number[] }> {
  const { rows: assignees } = await db.query<{ ressource_id: number }>(
    'SELECT DISTINCT ressource_id FROM assignation WHERE projet_id = ANY($1::int[])',
    [projets],
  );
  const taux = await lireTauxRessources(
    db,
    assignees.map((a) => a.ressource_id),
  );
  const jours = await lireCumulsProjets(db, projets, coupuresDe(lecture, taux.values()));
  const lignes: LigneCopiee[] = [];
  for (const { paire, jours: js } of jours.values()) {
    const mois = [...new Set(js.filter((j) => j.charge > 0).map((j) => j.jour.slice(0, 7)))].sort();
    if (mois.length === 0) continue;
    const t = taux.get(paire.ressource_id)!;
    const mes = mesurerPaire({ jours: js, lecture, mois });
    const val = valoriserPaire({
      jours: js,
      lecture,
      mois,
      taux: t.propres,
      taux_equipe: t.equipe,
    });
    mois.forEach((m, i) => {
      const j = mes.mois[i]!;
      if (j.realise + j.reste === 0) return;
      const e = val.mois[i]!;
      lignes.push({
        ...paire,
        mois: m,
        realise: j.realise,
        realise_non_valide: j.realise_non_valide,
        reste: j.reste,
        realise_cout: e.realise,
        realise_non_valide_cout: e.realise_non_valide,
        reste_cout: e.reste,
        cout: e.cout,
        taux_manquant: e.taux_manquant,
      });
    });
  }
  return {
    lignes,
    taux,
    projets: [...new Set([...jours.values()].map((e) => e.paire.projet_id))],
  };
}

/** Planning non recalculé (point 11) : projet ni clos ni sous un ancêtre clos, sans calcul ou modifié depuis. */
async function projetsNonRecalcules(db: Db, ids: number[]): Promise<Map<number, boolean>> {
  const { rows } = await db.query<{ id: number; parent_id: number | null; clos: boolean }>(
    'SELECT id, parent_id, clos FROM projet',
  );
  const parId = new Map(rows.map((r) => [r.id, r]));
  const { rows: anciens } = await db.query<{ id: number; ancien: boolean }>(
    `SELECT p.id, (NOT EXISTS (SELECT 1 FROM dernier_calcul)
              OR EXISTS (SELECT 1 FROM historique h JOIN dernier_calcul d ON true
                          WHERE h.projet_id = p.id AND h.quand > d.date)) AS ancien
       FROM projet p WHERE p.id = ANY($1::int[])`,
    [ids],
  );
  const ancien = new Map(anciens.map((r) => [r.id, r.ancien]));
  const sousClos = (id: number): boolean => {
    for (let p = parId.get(id); p; p = p.parent_id === null ? undefined : parId.get(p.parent_id)) {
      if (p.clos) return true;
    }
    return false;
  };
  return new Map(ids.map((id) => [id, !sousClos(id) && ancien.get(id) === true]));
}

export async function enregistrerArrete(
  pool: pg.Pool,
  acteur: Acteur,
  nom: string,
  dateArrete: string,
  monnaie = 'EUR',
  delaiVerrouMs?: number,
): Promise<ResultatEnregistrement> {
  return transactionSerialisee(
    pool,
    'arretes',
    async (db) => {
      const { rows: doublon } = await db.query(
        'SELECT 1 FROM arrete WHERE auteur_id = $1 AND lower(nom) = lower($2)',
        [acteur.id, nom],
      );
      if (doublon.length > 0) return { code: 'nom_existant' as const };
      const { rows: nb } = await db.query<{ n: string }>(
        'SELECT count(*) AS n FROM arrete WHERE auteur_id = $1',
        [acteur.id],
      );
      if (Number(nb[0]!.n) >= PLAFOND_ARRETES) return { code: 'plafond_arretes' as const };

      // Périmètre : projets ordinaires dont l'auteur voit les montants (administrateur : tous ; chef de projet : sa
      // portée d'écriture), sous-projets et clos compris (D-395 : fonction unique).
      const ecrits = [...(await projetsAMontants(db, acteur))];
      const { lignes, taux, projets: imputes } = await lireLignesBilan(db, ecrits, dateArrete);
      const { rows: vendues } = await db.query<{ element_id: number; projet_id: number }>(
        `SELECT a.id AS element_id, e.projet_id FROM activite a JOIN element e ON e.id = a.id
        WHERE e.projet_id = ANY($1::int[]) AND a.charge_vendue IS NOT NULL`,
        [ecrits],
      );
      const idsProjets = [...new Set([...imputes, ...vendues.map((v) => v.projet_id)])].sort(
        (a, b) => a - b,
      );
      if (idsProjets.length === 0) return { code: 'aucun_projet' as const };

      // Copies : projets, activités, ressources, disponible.
      const nonRecalcule = await projetsNonRecalcules(db, idsProjets);
      const otpProjets = await lireOtpProjets(db, acteur, idsProjets);
      // Bilan sans aucune ligne (périmètre à vendu seul) : refusé, il ne serait lisible par personne (SEC-69, D-410).
      if (lignes.length === 0) return { code: 'aucun_projet' as const };
      const { rows: projets } = await db.query<{
        id: number;
        parent_id: number | null;
        code: string;
        nom: string;
        clos: boolean;
        debut_planifie: string | null;
        fin_planifiee: string | null;
        chef: string | null;
      }>(
        `SELECT p.id, p.parent_id, p.code, p.nom, p.clos, p.debut_planifie::text AS debut_planifie,
              p.fin_planifiee::text AS fin_planifiee, ${nomAffiche('c')} AS chef
         FROM projet p LEFT JOIN utilisateur c ON c.id = p.chef_id WHERE p.id = ANY($1::int[])`,
        [idsProjets],
      );
      const idsActivites = [
        ...new Set([...lignes.map((l) => l.element_id), ...vendues.map((v) => v.element_id)]),
      ];
      const retenues = new Set(idsActivites);
      const arbre = (await lireArbreWbs(db, idsProjets)).filter((a) => retenues.has(a.element_id));
      const { rows: detailsActivites } = await db.query<{
        id: number;
        debut_planifie: string | null;
        fin_planifiee: string | null;
        charge_vendue: string | null;
      }>(
        `SELECT id, debut_planifie::text AS debut_planifie, fin_planifiee::text AS fin_planifiee,
              charge_vendue::text AS charge_vendue FROM activite WHERE id = ANY($1::int[])`,
        [idsActivites],
      );
      const detail = new Map(detailsActivites.map((a) => [a.id, a]));
      // Héritage de l'OTP de tous les projets en une fois (SEC-46, D-412 (2)).
      const otpActivites = new Map<number, string | null>();
      for (const [element, herite] of await lireOtpActivitesProjets(db, acteur, idsProjets)) {
        otpActivites.set(element, herite.otp_effectif);
      }
      const idsRessources = [...new Set(lignes.map((l) => l.ressource_id))];
      const { rows: utilisateurs } = await db.query<{
        id: number;
        nom: string;
        actif: boolean;
        equipe_id: number | null;
        equipe_nom: string | null;
        capacite: string;
        calendrier_id: number;
      }>(
        `SELECT u.id, ${nomAffiche('u')} AS nom, u.actif, u.equipe_id, e.nom AS equipe_nom,
              u.capacite::text AS capacite, u.calendrier_id
         FROM utilisateur u LEFT JOIN equipe e ON e.id = u.equipe_id WHERE u.id = ANY($1::int[])`,
        [idsRessources],
      );
      const moisLignes = lignes.map((l) => l.mois).sort();
      // Du premier au dernier mois des lignes, complété jusqu'à 12 mois depuis le premier (choix à ratifier, D-341 :
      // ARC-6 attend le disponible des 12 mois du tableau, 261 pour Alice en 2027).
      const disponibles =
        moisLignes.length === 0
          ? []
          : await lireDisponibles(
              db,
              utilisateurs,
              moisDe(moisLignes[0]!, plusTard(moisLignes.at(-1)!, decaler(moisLignes[0]!, 11))),
            );

      const { rows: auteur } = await db.query<{ nom: string }>(
        `SELECT ${nomAffiche('u')} AS nom FROM utilisateur u WHERE u.id = $1`,
        [acteur.id],
      );
      const { rows: creees } = await db.query<{ id: number; cree_le: Date }>(
        `INSERT INTO arrete (nom, date_arrete, auteur_id, auteur_nom, monnaie) VALUES ($1, $2::date, $3, $4, $5)
       RETURNING id, cree_le`,
        [nom, dateArrete, acteur.id, auteur[0]!.nom, monnaie],
      );
      const id = creees[0]!.id;

      await db.query(
        `INSERT INTO arrete_projet (arrete_id, projet_id, parent_id, code, nom, otp_effectif, chef,
                                  debut_planifie, fin_planifiee, clos, non_recalcule)
       SELECT $1, * FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[], $7::text[],
                                $8::date[], $9::date[], $10::bool[], $11::bool[])`,
        [
          id,
          projets.map((p) => p.id),
          projets.map((p) => p.parent_id),
          projets.map((p) => p.code),
          projets.map((p) => p.nom),
          projets.map((p) => otpProjets.get(p.id)?.otp_effectif ?? null),
          projets.map((p) => p.chef),
          projets.map((p) => p.debut_planifie),
          projets.map((p) => p.fin_planifiee),
          projets.map((p) => p.clos),
          projets.map((p) => nonRecalcule.get(p.id) === true),
        ],
      );
      if (arbre.length > 0) {
        await db.query(
          `INSERT INTO arrete_activite (arrete_id, element_id, projet_id, wbs, nom, otp_effectif,
                                      debut_planifie, fin_planifiee, charge_vendue)
         SELECT $1, * FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[], $7::date[],
                                  $8::date[], $9::numeric[])`,
          [
            id,
            arbre.map((a) => a.element_id),
            arbre.map((a) => a.projet_id),
            arbre.map((a) => a.wbs),
            arbre.map((a) => a.nom),
            arbre.map((a) => otpActivites.get(a.element_id) ?? null),
            arbre.map((a) => detail.get(a.element_id)?.debut_planifie ?? null),
            arbre.map((a) => detail.get(a.element_id)?.fin_planifiee ?? null),
            arbre.map((a) => detail.get(a.element_id)?.charge_vendue ?? null),
          ],
        );
      }
      if (utilisateurs.length > 0) {
        const resolus = utilisateurs.map((u) => {
          const t = taux.get(u.id)!;
          return resoudreTaux(t.propres, t.equipe, dateArrete);
        });
        await db.query(
          `INSERT INTO arrete_ressource (arrete_id, ressource_id, nom, actif, equipe_id, equipe_nom, taux, taux_source)
         SELECT $1, * FROM unnest($2::int[], $3::text[], $4::bool[], $5::int[], $6::text[], $7::numeric[],
                                  $8::text[])`,
          [
            id,
            utilisateurs.map((u) => u.id),
            utilisateurs.map((u) => u.nom),
            utilisateurs.map((u) => u.actif),
            utilisateurs.map((u) => u.equipe_id),
            utilisateurs.map((u) => u.equipe_nom),
            resolus.map((r) => r?.montant ?? null),
            resolus.map((r) => r?.source ?? null),
          ],
        );
      }
      if (disponibles.length > 0) {
        await db.query(
          `INSERT INTO arrete_disponible (arrete_id, ressource_id, mois, disponible)
         SELECT $1, r, (m || '-01')::date, d FROM unnest($2::int[], $3::text[], $4::numeric[]) AS t(r, m, d)`,
          [
            id,
            disponibles.map((d) => d.ressource_id),
            disponibles.map((d) => d.mois),
            disponibles.map((d) => d.disponible),
          ],
        );
      }
      if (lignes.length > 0) {
        await db.query(
          `INSERT INTO arrete_ligne (arrete_id, ressource_id, projet_id, element_id, mois, realise,
                                   realise_non_valide, reste, realise_cout, realise_non_valide_cout,
                                   reste_cout, cout, taux_manquant)
         SELECT $1, r, p, e, (m || '-01')::date, a, b, c, d, f, g, h, k
           FROM unnest($2::int[], $3::int[], $4::int[], $5::text[], $6::numeric[], $7::numeric[], $8::numeric[],
                       $9::numeric[], $10::numeric[], $11::numeric[], $12::numeric[], $13::bool[])
                AS t(r, p, e, m, a, b, c, d, f, g, h, k)`,
          [
            id,
            lignes.map((l) => l.ressource_id),
            lignes.map((l) => l.projet_id),
            lignes.map((l) => l.element_id),
            lignes.map((l) => l.mois),
            lignes.map((l) => l.realise),
            lignes.map((l) => l.realise_non_valide),
            lignes.map((l) => l.reste),
            lignes.map((l) => l.realise_cout),
            lignes.map((l) => l.realise_non_valide_cout),
            lignes.map((l) => l.reste_cout),
            lignes.map((l) => l.cout),
            lignes.map((l) => l.taux_manquant),
          ],
        );
      }
      return {
        resume: {
          id,
          nom,
          date_arrete: dateArrete,
          cree_le: creees[0]!.cree_le.toISOString(),
          auteur: { id: acteur.id, nom: auteur[0]!.nom },
        },
      };
    },
    delaiVerrouMs,
  );
}
