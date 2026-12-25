import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { estReference, nomContrainte } from '../db/erreurs.js';
import type { Db } from '../db/erreurs.js';
import {
  bornesFusionnees,
  controlerBornes,
  controlerCycle,
  controlerDeplacement,
  verrouillerGraphe,
  etaleeBornee,
  RefusBorneEtalee,
  type Bornes,
} from '../planning/bornes.js';
import { transaction } from '../db/transaction.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { int4Corps, idCorps, rangCorps } from '../planning/identifiant.js';
import { finirAssignations } from '../planning/assignations.js';
import {
  creerActivite,
  creerJalon,
  deplacerElement,
  lireActivite,
  lireActivites,
  lireElement,
  type ElementLu,
  lireJalon,
  lireJalons,
  lirePlanning,
  modifierActivite,
  modifierJalon,
  supprimerElement,
} from '../planning/elements.js';
import {
  activiteADescendantsOuverts,
  ancetreActiviteClose,
  controlerDestination,
  projetOuAncetreClos,
  RefusCloture,
  verrouillerRacines,
} from '../planning/cloture.js';
import {
  deplacerVersProjet,
  RefusDeplacement,
  verrouillerDansProjet,
} from '../planning/deplacer-projet.js';
import { verrouillerAuteur, voitNotes } from '../planning/projets.js';
import { elementsAvecRessource } from '../planning/sans-ressource.js';
import { lireAssignees, lireVendu, vueActivite, vueJalon } from '../planning/vendu.js';
import { voitMontants } from '../droits/montants.js';
import { voitSuivi } from '../droits/roles.js';
import { lireEnveloppes } from '../planning/enveloppes.js';
import { avecOtp, lireOtpActivites } from '../planning/otp.js';
import { otpCorps } from './otp.js';
import type { AppDeps } from '../app.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { rattraperApres } from '../planning/imputation-auto.js';
import { requireUser } from './acces.js';
import { dateBornee, nomCorps } from './corps-communs.js';
import { invalide, traduireErreur } from './erreurs-planning.js';

const date = dateBornee.nullable();
// charge vendue (D-149 (3)) : nombre de 0 à 999999,99 à deux décimales au plus, ou null
const chargeVendue = z
  .number()
  .min(0)
  .max(999999.99)
  .refine((v) => Number(v.toFixed(2)) === v)
  .nullable();
// notes (D-270) : espaces de bord retirés, vide = null, 500 points de code au plus
const notesCorps = z
  .string()
  .transform((t) => t.trim())
  .refine((t) => [...t].length <= 500)
  .transform((t) => (t === '' ? null : t))
  .nullable();
const modes = z.enum([
  'ASAP',
  'START',
  'STARR',
  'ALAP',
  'FDUR',
  'DDUR',
  'REGUL',
  'MAN',
  'ETAL',
  'EQUIPE',
]);
// charge commune d'une activité EQUIPE (D-446) : jours, ≥ 0, au plus 999999,99, deux décimales au plus
const chargeCommune = z
  .number()
  .min(0)
  .max(999999.99)
  .refine((v) => Number(v.toFixed(2)) === v)
  .nullable();
// bornes d'une activité étalée (D-296) : identifiant d'élément ou null ; contrôles en 422 (§3)
const borne = idCorps.nullable();
const position = {
  parent_id: idCorps.nullable().default(null),
  rang: rangCorps.optional(),
};

// strictObject : les dates planifiées, les drapeaux et toute clé inconnue sont refusés (400).
const creationActivite = z.strictObject({
  nom: nomCorps,
  ...position,
  mode: modes.default('ASAP'),
  priorite: z.number().int().min(0).max(1000).default(500),
  debut_valide: date.default(null),
  fin_valide: date.default(null),
  duree_validee: int4Corps.nullable().default(null),
  charge_vendue: chargeVendue.default(null),
  charge_commune: chargeCommune.default(null),
  otp: otpCorps.default(null),
  notes: notesCorps.default(null),
  borne_apres_id: borne.optional(),
  borne_avant_id: borne.optional(),
});
const modificationActivite = z
  .strictObject({
    nom: nomCorps,
    mode: modes,
    priorite: z.number().int().min(0).max(1000),
    debut_valide: date,
    fin_valide: date,
    duree_validee: int4Corps.nullable(),
    close: z.boolean(),
    charge_vendue: chargeVendue,
    charge_commune: chargeCommune,
    otp: otpCorps,
    notes: notesCorps,
    borne_apres_id: borne,
    borne_avant_id: borne,
    parent_id: idCorps.nullable(),
  })
  .partial();
const creationJalon = z.strictObject({
  nom: nomCorps,
  ...position,
  type: z.enum(['flottant', 'fixe']).default('flottant'),
  date_validee: date.default(null),
  date_client: date.default(null),
});
const modificationJalon = z
  .strictObject({
    nom: nomCorps,
    type: z.enum(['flottant', 'fixe']),
    date_validee: date,
    date_client: date,
    parent_id: idCorps.nullable(),
  })
  .partial();
const deplacement = z.strictObject({
  projet_id: idCorps.optional(),
  parent_id: idCorps.nullable().optional(),
  rang: rangCorps.optional(),
});

/** Corps qui porte la clé `charge_vendue`, quelle que soit sa valeur (D-265 (3) : 403 au leader). */
const porteChargeVendue = (corps: unknown): boolean =>
  typeof corps === 'object' && corps !== null && 'charge_vendue' in corps;

/**
 * Nouveau parent envoyé avec les champs (§6 « Saisie des activités » point 1, D-525) : l'élément va en dernier dans la
 * nouvelle fratrie, avant l'écriture des champs. Verrous dans l'ordre du déplacement : auteur, racines, graphe.
 * Renvoie vrai si l'élément a changé de parent ; `controlerDeplacement` est alors à faire sur l'état final.
 */
async function changerParent(
  db: Db,
  par: number,
  lu: ElementLu,
  parentId: number | null | undefined,
): Promise<boolean> {
  if (parentId === undefined) return false;
  await verrouillerAuteur(db, par);
  await verrouillerRacines(db, [lu.projet_id]);
  await verrouillerGraphe(db);
  const relu = await lireElement(db, lu.id);
  if (!relu) throw new RefusDeplacement(404, 'Introuvable');
  if (relu.projet_id !== lu.projet_id) {
    throw new RefusDeplacement(409, 'Élément déplacé entre-temps');
  }
  if (relu.parent_id === parentId) return false;
  // vente retirée dans le même envoi : contrôlée par `controlerVente`, après l'écriture des champs (D-528)
  await db.query('SET CONSTRAINTS element_controle_vendu DEFERRED');
  await deplacerElement(
    db,
    par,
    relu.id,
    relu.type,
    relu.projet_id,
    relu.parent_id,
    parentId,
    undefined,
  );
  await controlerDestination(db, relu.projet_id, parentId);
  return true;
}

/** Une seule vente par branche, sur l'état final d'un changement de parent (`changerParent`). */
const controlerVente = (db: Db) => db.query('SET CONSTRAINTS element_controle_vendu IMMEDIATE');

/** Clés de bornes présentes dans le corps (une clé absente n'est pas une valeur). */
function bornesDuCorps(d: {
  borne_apres_id?: number | null | undefined;
  borne_avant_id?: number | null | undefined;
}): Partial<Bornes> {
  return {
    ...(d.borne_apres_id === undefined ? {} : { borne_apres_id: d.borne_apres_id }),
    ...(d.borne_avant_id === undefined ? {} : { borne_avant_id: d.borne_avant_id }),
  };
}

/** Bornes non nulles : le cycle des arcs des bornes est contrôlé (§3 (4)). */
const bornePosee = (b: Bornes): boolean => b.borne_apres_id !== null || b.borne_avant_id !== null;

/** Suppression d'une borne (§3, D-296) : 422 `borne_etalee`, après le 409 des enfants. */
async function refuserSiBorne(db: Db, projetId: number, id: number): Promise<void> {
  const nom = await etaleeBornee(db, projetId, id);
  if (nom !== null) throw new RefusBorneEtalee(nom);
}

/**
 * Clé étrangère RESTRICT des bornes (23001), filet sous `borne_etalee` en cas de concurrence. Seules les clés
 * des bornes : le RESTRICT des imputations garde sa réponse 409 (SEC-36, D-304).
 */
const estRestriction = (err: unknown): boolean =>
  (err as { code?: string })?.code === '23001' &&
  ['activite_borne_apres_fk', 'activite_borne_avant_fk'].includes(nomContrainte(err) ?? '');

/** « Activité finie » (D-324, point 6) : corps JSON `{}` exigé (SEC-51 : un corps absent est refusé). */
const corpsVide = z.strictObject({});
const ACTIVITE_PARENTE = { erreur: 'Activité parente', code: 'activite_parente' };
const ACTIVITE_CLOSE = { erreur: 'Activité déjà close', code: 'activite_close' };

/** Durée validée 1 par défaut pour FDUR et DDUR. */
const dureeParDefaut = (mode: string, duree: number | null): number | null =>
  duree === null && (mode === 'FDUR' || mode === 'DDUR') ? 1 : duree;

export function elementsRoutes(
  app: FastifyInstance,
  { pool, aujourdhui, entreControleEtEcriture }: AppDeps,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  const opts = { preHandler: requireUser };
  type ParamId = { Params: { id: string } };

  app.get<ParamId>('/api/projets/:id/planning', opts, async (request, reply) => {
    const projetId = identifiant(request.params.id);
    const acces = await verdictProjet(pool, request.user!, projetId, false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const finances = voitMontants(request.user!, acces.peutEcrire);
    const suivi = voitSuivi(request.user!, acces.peutEcrire);
    const lignes = await lirePlanning(pool, acces.projet.id, suivi, finances);
    const avec = await elementsAvecRessource(pool, [acces.projet.id]);
    // D-316 : `sans_ressource` toujours faux pour un jalon
    return lignes.map((l) => ({ ...l, sans_ressource: l.type === 'activite' && !avec.has(l.id) }));
  });

  // --- activités ---
  app.get<ParamId>('/api/projets/:id/activites', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const vendu = await lireVendu(pool, acces.projet.id);
    const suivi = voitSuivi(request.user!, acces.peutEcrire);
    const assignees = suivi ? await lireAssignees(pool, acces.projet.id) : undefined;
    const herite = await lireOtpActivites(pool, request.user!, acces.projet.id);
    const enveloppes = await lireEnveloppes(pool, acces.projet.id, suivi);
    return (await lireActivites(pool, acces.projet.id)).map((a) =>
      avecOtp(
        vueActivite(
          a,
          vendu,
          suivi,
          assignees,
          voitMontants(request.user!, acces.peutEcrire),
          voitNotes(request.user!),
          enveloppes,
        ),
        a.id,
        herite,
      ),
    );
  });

  app.post<ParamId>('/api/projets/:id/activites', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), true);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const finances = voitMontants(request.user!, true);
    if (!finances && porteChargeVendue(request.body)) return refuser(reply, 'interdit');
    const body = creationActivite.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const { borne_apres_id, borne_avant_id, ...d } = body.data;
    const bornes = bornesFusionnees(
      null,
      bornesDuCorps({ borne_apres_id, borne_avant_id }),
      d.mode,
    );
    try {
      const activite = await transaction(pool, async (db) => {
        await verrouillerRacines(db, [acces.projet.id]);
        const creee = await creerActivite(
          db,
          request.user!.id,
          acces.projet.id,
          { ...d, ...bornes, duree_validee: dureeParDefaut(d.mode, d.duree_validee) },
          async (id) => {
            await controlerDestination(db, acces.projet.id, d.parent_id);
            await controlerBornes(db, acces.projet.id, id, d.mode, bornes);
          },
        );
        if (bornePosee(bornes)) await controlerCycle(db, acces.projet.id);
        return avecOtp(
          vueActivite(
            creee,
            await lireVendu(db, acces.projet.id),
            true,
            await lireAssignees(db, acces.projet.id),
            finances,
            voitNotes(request.user!),
            await lireEnveloppes(db, acces.projet.id, true),
          ),
          creee.id,
          await lireOtpActivites(db, request.user!, acces.projet.id),
        );
      });
      return reply.code(201).send(activite);
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.patch<ParamId>('/api/activites/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const activite = id === null ? null : await lireActivite(pool, id);
    const acces = await verdictProjet(pool, request.user!, activite?.projet_id ?? null, true);
    if (acces.verdict || !activite) return refuser(reply, acces.verdict ?? 'introuvable');
    const finances = voitMontants(request.user!, true);
    if (!finances && porteChargeVendue(request.body)) return refuser(reply, 'interdit');
    const body = modificationActivite.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const { close, parent_id: parentId, ...champs } = body.data;
    const definis = Object.fromEntries(Object.entries(champs).filter(([, v]) => v !== undefined));
    try {
      let deplacee = false;
      const resultat = await transaction(pool, async (db) => {
        deplacee = await changerParent(
          db,
          request.user!.id,
          { ...activite, type: 'activite' },
          parentId,
        );
        await verrouillerRacines(db, [activite.projet_id]);
        // relecture sous verrou : la fusion part de l'état courant, pas de celui lu hors transaction
        await verrouillerDansProjet(db, 'element', activite);
        const avant = await lireActivite(db, activite.id);
        if (!avant) return null;
        const fusion = { ...avant, ...definis };
        const bornes = bornesFusionnees(avant, bornesDuCorps(body.data), fusion.mode);
        const apres = await modifierActivite(
          db,
          request.user!.id,
          activite.id,
          {
            nom: fusion.nom,
            mode: fusion.mode,
            priorite: fusion.priorite,
            debut_valide: fusion.debut_valide,
            fin_valide: fusion.fin_valide,
            duree_validee: dureeParDefaut(fusion.mode, fusion.duree_validee),
            charge_vendue: fusion.charge_vendue,
            charge_commune: fusion.charge_commune,
            otp: fusion.otp,
            notes: fusion.notes,
            ...bornes,
            ...(close === undefined ? {} : { close }),
          },
          async () => {
            // D-083 (2), (3) : seules les transitions de clôture sont contrôlées (D-083 (7)).
            if (close === true && avant.close === false) {
              if (await activiteADescendantsOuverts(db, activite.id)) {
                throw new RefusCloture('enfants_ouverts');
              }
            }
            if (close === false && avant.close === true) {
              const parentClos =
                (await ancetreActiviteClose(db, activite.id)) ||
                (await projetOuAncetreClos(db, activite.projet_id, true));
              if (parentClos) throw new RefusCloture('parent_clos');
            }
            // bornes (§3, D-296) : après les 422 existants
            await controlerBornes(db, activite.projet_id, activite.id, fusion.mode, bornes);
            // D-532 : une activité qui reste close ne reprend pas de charge commune
            const resteClose = avant.close && close !== false;
            if (resteClose && (fusion.charge_commune ?? 0) > (avant.charge_commune ?? 0)) {
              throw new RefusCloture('activite_close');
            }
          },
        );
        if (deplacee) {
          await controlerVente(db);
          await controlerDeplacement(db, activite.projet_id);
        } else if (bornePosee(bornes)) await controlerCycle(db, activite.projet_id);
        return avecOtp(
          vueActivite(
            apres,
            await lireVendu(db, apres.projet_id),
            true,
            await lireAssignees(db, apres.projet_id),
            finances,
            voitNotes(request.user!),
            await lireEnveloppes(db, apres.projet_id, true),
          ),
          apres.id,
          await lireOtpActivites(db, request.user!, apres.projet_id),
        );
      });
      // D-421 (point 35) : début, fin, mode ou état modifiés : rattrapage des assignations de l'activité
      if (
        resultat &&
        (deplacee ||
          body.data.debut_valide !== undefined ||
          body.data.fin_valide !== undefined ||
          body.data.mode !== undefined ||
          close !== undefined)
      ) {
        await rattraperApres(pool, jourDuServeur(), { activites: [activite.id] }, request.log);
      }
      return resultat ?? refuser(reply, 'introuvable');
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  // Activité finie (D-324, point 6) : restes à 0 (charge = réel), puis clôture, en une transaction.
  app.post<ParamId>('/api/activites/:id/finir', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const activite = id === null ? null : await lireActivite(pool, id);
    const acces = await verdictProjet(pool, request.user!, activite?.projet_id ?? null, true);
    if (acces.verdict || !activite) return refuser(reply, acces.verdict ?? 'introuvable');
    if (!corpsVide.safeParse(request.body).success) return reply.code(400).send(invalide);
    const finances = voitMontants(request.user!, true);
    try {
      const resultat = await transaction(pool, async (db) => {
        await verrouillerRacines(db, [activite.projet_id]);
        await verrouillerDansProjet(db, 'element', activite);
        const avant = await lireActivite(db, activite.id);
        if (!avant) return null;
        if (avant.est_parent) return 'activite_parente' as const;
        if (avant.close) return 'activite_close' as const;
        const parentClos =
          (await ancetreActiviteClose(db, activite.id)) ||
          (await projetOuAncetreClos(db, activite.projet_id, true));
        if (parentClos) throw new RefusCloture('parent_clos');
        await finirAssignations(db, request.user!.id, activite.id);
        const apres = await modifierActivite(db, request.user!.id, activite.id, {
          nom: avant.nom,
          mode: avant.mode,
          priorite: avant.priorite,
          debut_valide: avant.debut_valide,
          fin_valide: avant.fin_valide,
          duree_validee: avant.duree_validee,
          charge_vendue: avant.charge_vendue,
          otp: avant.otp,
          notes: avant.notes,
          borne_apres_id: avant.borne_apres_id,
          borne_avant_id: avant.borne_avant_id,
          close: true,
        });
        return avecOtp(
          vueActivite(
            apres,
            await lireVendu(db, apres.projet_id),
            true,
            await lireAssignees(db, apres.projet_id),
            finances,
            voitNotes(request.user!),
          ),
          apres.id,
          await lireOtpActivites(db, request.user!, apres.projet_id),
        );
      });
      if (resultat === 'activite_parente') return reply.code(422).send(ACTIVITE_PARENTE);
      if (resultat === 'activite_close') return reply.code(422).send(ACTIVITE_CLOSE);
      return resultat ?? refuser(reply, 'introuvable');
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.delete<ParamId>('/api/activites/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const activite = id === null ? null : await lireActivite(pool, id);
    const acces = await verdictProjet(pool, request.user!, activite?.projet_id ?? null, true);
    if (acces.verdict || !activite) return refuser(reply, acces.verdict ?? 'introuvable');
    const enfants = { erreur: 'L’activité a des enfants' };
    try {
      const verdict = await transaction(pool, async (db) => {
        await verrouillerDansProjet(db, 'element', activite);
        // 409 (enfants) d'abord, puis 422 `borne_etalee` (§3, D-296)
        const { rowCount } = await db.query('SELECT 1 FROM element WHERE parent_id = $1 LIMIT 1', [
          activite.id,
        ]);
        if (rowCount) return 'enfants' as const;
        await refuserSiBorne(db, activite.projet_id, activite.id);
        await supprimerElement(db, request.user!.id, activite.id, 'activite');
        return null;
      });
      if (verdict === 'enfants') return reply.code(409).send(enfants);
      return reply.code(204).send();
    } catch (err) {
      // SEC-34 (D-304) : 23001 sans nom retrouvé → 422 `borne_etalee` sans nom
      if (estRestriction(err)) {
        const nom = await etaleeBornee(pool, activite.projet_id, activite.id);
        return traduireErreur(new RefusBorneEtalee(nom), reply);
      }
      if (err instanceof RefusBorneEtalee) return traduireErreur(err, reply);
      if (estReference(err)) return reply.code(409).send(enfants);
      throw err;
    }
  });

  // --- jalons ---
  app.get<ParamId>('/api/projets/:id/jalons', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const suivi = voitSuivi(request.user!, acces.peutEcrire);
    return (await lireJalons(pool, acces.projet.id)).map((j) => vueJalon(j, suivi));
  });

  app.post<ParamId>('/api/projets/:id/jalons', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), true);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const body = creationJalon.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      return reply.code(201).send(
        await transaction(pool, async (db) => {
          await verrouillerRacines(db, [acces.projet.id]);
          const cree = await creerJalon(db, request.user!.id, acces.projet.id, body.data);
          await controlerDestination(db, acces.projet.id, body.data.parent_id);
          return vueJalon(cree, true);
        }),
      );
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.patch<ParamId>('/api/jalons/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const jalon = id === null ? null : await lireJalon(pool, id);
    const acces = await verdictProjet(pool, request.user!, jalon?.projet_id ?? null, true);
    if (acces.verdict || !jalon) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = modificationJalon.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const { parent_id: parentId, ...champs } = body.data;
    const definis = Object.fromEntries(Object.entries(champs).filter(([, v]) => v !== undefined));
    try {
      const resultat = await transaction(pool, async (db) => {
        const deplace = await changerParent(
          db,
          request.user!.id,
          { ...jalon, type: 'jalon' },
          parentId,
        );
        // relecture sous verrou : la fusion part de l'état courant
        await verrouillerDansProjet(db, 'element', jalon);
        const courant = await lireJalon(db, jalon.id);
        if (!courant) return null;
        const fusion = { ...courant, ...definis };
        const apres = await modifierJalon(db, request.user!.id, jalon.id, {
          nom: fusion.nom,
          type: fusion.type,
          date_validee: fusion.date_validee,
          date_client: fusion.date_client,
        });
        if (deplace) await controlerDeplacement(db, jalon.projet_id);
        return vueJalon(apres, true);
      });
      return resultat ?? refuser(reply, 'introuvable');
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.delete<ParamId>('/api/jalons/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const jalon = id === null ? null : await lireJalon(pool, id);
    const acces = await verdictProjet(pool, request.user!, jalon?.projet_id ?? null, true);
    if (acces.verdict || !jalon) return refuser(reply, acces.verdict ?? 'introuvable');
    try {
      await transaction(pool, async (db) => {
        await verrouillerDansProjet(db, 'element', jalon);
        await refuserSiBorne(db, jalon.projet_id, jalon.id);
        await supprimerElement(db, request.user!.id, jalon.id, 'jalon');
      });
      return reply.code(204).send();
    } catch (err) {
      // SEC-34 (D-304) : 23001 sans nom retrouvé → 422 `borne_etalee` sans nom
      if (estRestriction(err)) {
        const nom = await etaleeBornee(pool, jalon.projet_id, jalon.id);
        return traduireErreur(new RefusBorneEtalee(nom), reply);
      }
      if (err instanceof RefusBorneEtalee) return traduireErreur(err, reply);
      throw err;
    }
  });

  // --- déplacement dans le WBS ---
  app.post<ParamId>('/api/elements/:id/deplacer', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const element = id === null ? null : await lireElement(pool, id);
    const acces = await verdictProjet(pool, request.user!, element?.projet_id ?? null, true);
    if (acces.verdict || !element) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = deplacement.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send(invalide);
    const depart = element.projet_id;
    const arrivee = body.data.projet_id ?? depart;
    // vers un autre projet (D-503) : racine par défaut ; droit d'écriture sur les deux
    const parentId =
      body.data.parent_id === undefined
        ? arrivee === depart
          ? element.parent_id
          : null
        : body.data.parent_id;
    if (arrivee !== depart) {
      const vers = await verdictProjet(pool, request.user!, arrivee, true);
      if (vers.verdict) return refuser(reply, vers.verdict);
    }
    await entreControleEtEcriture?.('element-deplacement');
    let deplaces = [element.id];
    try {
      await transaction(pool, async (db) => {
        await verrouillerAuteur(db, request.user!.id);
        await verrouillerRacines(db, [depart, arrivee]);
        // contrôle et écriture sous le verrou du graphe, comme la pose de borne (D-298, D-311)
        await verrouillerGraphe(db);
        const relu = await lireElement(db, element.id);
        if (!relu) throw new RefusDeplacement(404, 'Introuvable');
        if (relu.projet_id !== depart) {
          throw new RefusDeplacement(409, 'Élément déplacé entre-temps');
        }
        if (arrivee !== depart) {
          deplaces = await deplacerVersProjet(
            db,
            request.user!,
            relu,
            arrivee,
            parentId,
            body.data.rang,
          );
          return;
        }
        await deplacerElement(
          db,
          request.user!.id,
          element.id,
          element.type,
          depart,
          relu.parent_id,
          parentId,
          body.data.rang,
        );
        await controlerDestination(db, depart, parentId);
        // une borne ne devient ni ancêtre ni descendant de son activité étalée ; aucun cycle (§3, D-296)
        await controlerDeplacement(db, depart);
      });
    } catch (err) {
      return traduireErreur(err, reply);
    }
    // D-421 (point 35) : parent ou projet changé : rattrapage des assignations déplacées
    if (arrivee !== depart || parentId !== element.parent_id) {
      await rattraperApres(pool, jourDuServeur(), { activites: deplaces }, request.log);
    }
    const lignes = await lirePlanning(pool, arrivee, true, voitMontants(request.user!, true));
    return lignes.find((l) => l.id === element.id);
  });
}
