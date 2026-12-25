import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { estContrainte, estDoublon, estReference, nomContrainte } from '../db/erreurs.js';
import { verdictProjet, type Verdict } from '../planning/acces.js';
import {
  accesProjet,
  chefValide,
  creerProjet,
  FratrieInvalide,
  modelesVisibles,
  modifierProjet,
  ordonnerFratrie,
  projetsVisibles,
  supprimerProjet,
  verrouillerAuteur,
  type Acteur,
  type NouveauProjet,
} from '../planning/projets.js';
import { copierProjet, DateHorsBornes } from '../planning/copie.js';
import {
  projetAEnfantsOuverts,
  projetClos,
  projetOuAncetreClos,
  RefusCloture,
  verrouillerRacines,
} from '../planning/cloture.js';
import type { Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import { avecOtp, lireOtpProjets } from '../planning/otp.js';
import { otpCorps } from './otp.js';
import type { AppDeps } from '../app.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { rattraperApres } from '../planning/imputation-auto.js';
import { requireUser } from './acces.js';
import { dateBornee, nomCorps, TEXTE_COURT_MAX } from './corps-communs.js';

/** Chef refusé à la relecture dans la transaction (SEC-55, SEC-57, D-420) : même réponse que le contrôle préalable. */
class ChefInvalide extends Error {
  constructor() {
    super('Chef de projet invalide');
  }
}
import { estChef } from '../auth/user.js';
import { litProjets, modifieProjets } from '../droits/roles.js';

const champsProjet = {
  code: z.string().trim().min(1).max(TEXTE_COURT_MAX),
  nom: nomCorps,
  parent_id: idCorps.nullable(),
  priorite: z.number().int().min(0).max(1000),
  chef_id: idCorps,
  date_debut: dateBornee,
  otp: otpCorps,
};

// strictObject : toute clé inconnue (dont est_modele, fixé à la création, D-038) est refusée.
// Code facultatif à la création (SPEC §11.1 bis, D-524) : absent, il est tiré du nom.
const creation = z.strictObject({
  code: champsProjet.code.optional(),
  nom: champsProjet.nom,
  date_debut: champsProjet.date_debut,
  parent_id: champsProjet.parent_id.optional(),
  priorite: champsProjet.priorite.optional(),
  chef_id: champsProjet.chef_id.optional(),
  otp: champsProjet.otp.optional(),
});
// Un modèle a pour chef l'administrateur qui le crée (SPEC §11.1) : un chef_id envoyé est ignoré.
const creationModele = z.strictObject({
  chef_id: idCorps.optional(),
  code: champsProjet.code.optional(),
  nom: champsProjet.nom,
  date_debut: champsProjet.date_debut,
  parent_id: champsProjet.parent_id.optional(),
  priorite: champsProjet.priorite.optional(),
  otp: champsProjet.otp.optional(),
});
const copie = z.strictObject({
  nom: champsProjet.nom,
  code: champsProjet.code.optional(),
  date_debut: champsProjet.date_debut,
  sous_projets: z.boolean().default(true),
  affectations: z.boolean().default(true),
  est_modele: z.boolean().default(false),
  // « Créer depuis un modèle » seulement (§11.3, D-490)
  parent_id: champsProjet.parent_id.default(null),
});
const modification = z.strictObject({ ...champsProjet, clos: z.boolean() }).partial();
// Ordre complet d'une fratrie (D-287, SPEC §5.10 point 6) : parent_id obligatoire (null = racines).
const ordreFratrie = z.strictObject({
  parent_id: idCorps.nullable(),
  ids: z.array(idCorps).min(1),
});

const introuvable = { erreur: 'Projet introuvable' };
const arborescenceInvalide = {
  erreur: 'Arborescence de projets invalide',
  code: 'arborescence_invalide',
};

/** Droit sur le projet parent perdu entre le contrôle et l'écriture (SEC-170). */
class RefusParent extends Error {
  constructor(readonly verdict: Verdict) {
    super(verdict);
  }
}

/** Rang en double vu par la base (SEC-132) : deux ordres enregistrés en même temps. */
const refusRang = (reply: FastifyReply) =>
  reply.code(409).send({ erreur: 'Ordre modifié en même temps, réessayez' });

export function projetsRoutes(
  app: FastifyInstance,
  { pool, entreControleEtEcriture, aujourdhui }: AppDeps,
): void {
  const opts = { preHandler: requireUser };

  /** Verdict d'accès : 'introuvable' (404) si invisible, 'interdit' (403) si lecture seule, sinon null. */
  async function verdict(
    request: FastifyRequest,
    id: number,
    ecriture: boolean,
  ): Promise<Verdict | null> {
    const acces = await accesProjet(pool, request.user!, id);
    if (!acces) return 'introuvable';
    if (ecriture && !acces.peutEcrire) return 'interdit';
    return null;
  }

  /** La route envoie la réponse correspondant au verdict. */
  function refuser(reply: FastifyReply, v: Verdict) {
    return v === 'introuvable'
      ? reply.code(404).send(introuvable)
      : reply.code(403).send({ erreur: 'Interdit' });
  }

  function traduire(err: unknown, reply: FastifyReply) {
    if (err instanceof ChefInvalide) return reply.code(422).send({ erreur: err.message });
    if (err instanceof RefusCloture) {
      return reply.code(422).send({ erreur: err.message, code: err.code });
    }
    if (err instanceof RefusParent) return refuser(reply, err.verdict);
    if (estDoublon(err) && nomContrainte(err) === 'projet_rang_unique') return refusRang(reply);
    if (estDoublon(err)) return reply.code(409).send({ erreur: 'Code déjà utilisé' });
    if (estContrainte(err) || estReference(err)) {
      return reply.code(422).send(arborescenceInvalide);
    }
    throw err;
  }

  /** Droit d'écriture sur le projet parent, relu sous le verrou de sa racine (SEC-170, D-519). */
  async function relireParent(db: Db, user: Acteur, parentId: number): Promise<void> {
    const v = await verdictProjet(db, user, parentId, true);
    if (v.verdict) throw new RefusParent(v.verdict);
  }

  /** Création sous un parent (D-083 (3), (6)) : verrou de la racine, droit relu, refus si le parent est clos. */
  async function sousParent<T>(
    db: Db,
    user: Acteur,
    parentId: number | null,
    creer: () => Promise<T>,
  ) {
    if (parentId !== null) {
      await verrouillerRacines(db, [parentId]);
      await relireParent(db, user, parentId);
      if (await projetClos(db, parentId)) throw new RefusCloture('parent_clos');
    }
    return creer();
  }

  const creerSousParent = (db: Db, user: Acteur, nouveau: NouveauProjet) =>
    sousParent(db, user, nouveau.parent_id, () => creerProjet(db, user.id, nouveau));

  app.get('/api/projets', opts, async (request, reply) => {
    if (!litProjets(request.user!.role)) return reply.code(403).send({ erreur: 'Interdit' });
    const projets = await projetsVisibles(pool, request.user!);
    const herite = await lireOtpProjets(
      pool,
      request.user!,
      projets.map((p) => p.id),
    );
    return projets.map((p) => ({ ...avecOtp(p, p.id, herite), sans_ressource: true })); // D-320
  });

  app.get('/api/modeles', opts, async (request, reply) => {
    if (!litProjets(request.user!.role)) return reply.code(403).send({ erreur: 'Interdit' });
    const modeles = await modelesVisibles(pool, request.user!);
    const herite = await lireOtpProjets(
      pool,
      request.user!,
      modeles.map((p) => p.id),
    );
    return modeles.map((p) => ({ ...avecOtp(p, p.id, herite), sans_ressource: true })); // D-320
  });

  app.post('/api/modeles', opts, async (request, reply) => {
    const user = request.user!;
    if (user.role !== 'administrateur') return reply.code(403).send({ erreur: 'Interdit' });
    const body = creationModele.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const d = body.data;
    if (d.parent_id != null) {
      const v = await verdict(request, d.parent_id, true);
      if (v) return refuser(reply, v);
    }
    const nouveau: NouveauProjet = {
      code: d.code,
      nom: d.nom,
      parent_id: d.parent_id ?? null,
      priorite: d.priorite ?? 500,
      chef_id: user.id,
      date_debut: d.date_debut,
      est_modele: true,
      otp: d.otp ?? null,
    };
    try {
      const cree = await transaction(pool, (db) => creerSousParent(db, user, nouveau));
      return reply
        .code(201)
        .send(avecOtp(cree, cree.id, await lireOtpProjets(pool, user, [cree.id])));
    } catch (err) {
      return traduire(err, reply);
    }
  });

  // Ordre des projets (D-287, SPEC §5.10 point 6) : administrateur seul ; refus sans écriture.
  app.put('/api/projets/ordre', opts, async (request, reply) => {
    const user = request.user!;
    if (user.role !== 'administrateur') return reply.code(403).send({ erreur: 'Interdit' });
    const body = ordreFratrie.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    try {
      return await transaction(pool, (db) =>
        ordonnerFratrie(db, user.id, body.data.parent_id, body.data.ids),
      );
    } catch (err) {
      if (estDoublon(err)) return refusRang(reply);
      if (err instanceof FratrieInvalide) {
        return reply.code(422).send({ erreur: err.message, code: 'fratrie_invalide' });
      }
      throw err;
    }
  });

  app.get<{ Params: { id: string } }>('/api/projets/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const [projet] = id === null ? [] : await projetsVisibles(pool, request.user!, id);
    if (!projet) return reply.code(404).send(introuvable);
    return avecOtp(projet, projet.id, await lireOtpProjets(pool, request.user!, [projet.id]));
  });

  app.post('/api/projets', opts, async (request, reply) => {
    const user = request.user!;
    if (!modifieProjets(user.role)) return reply.code(403).send({ erreur: 'Interdit' });
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const d = body.data;
    // Seul l'administrateur désigne le chef (D-028) ; un chef de projet l'est de ses projets.
    if (estChef(user.role) && d.chef_id !== undefined && d.chef_id !== user.id) {
      return reply.code(403).send({ erreur: 'Seul l’administrateur désigne le chef de projet' });
    }
    const chefId = estChef(user.role) ? user.id : (d.chef_id ?? user.id);
    if (!(await chefValide(pool, chefId))) {
      return reply.code(422).send({ erreur: 'Chef de projet invalide' });
    }
    if (d.parent_id != null) {
      const v = await verdict(request, d.parent_id, true);
      if (v) return refuser(reply, v);
    }
    const nouveau: NouveauProjet = {
      code: d.code,
      nom: d.nom,
      parent_id: d.parent_id ?? null,
      priorite: d.priorite ?? 500,
      chef_id: chefId,
      date_debut: d.date_debut,
      otp: d.otp ?? null,
    };
    await entreControleEtEcriture?.('projet-creation');
    try {
      const cree = await transaction(pool, async (db) => {
        // SEC-55 (D-420) : chef relu sous verrou dans la transaction (suppression concurrente)
        await verrouillerAuteur(db, user.id);
        if (!(await chefValide(db, chefId, false, 'FOR KEY SHARE'))) throw new ChefInvalide();
        await entreControleEtEcriture?.('projet-creation-ecriture');
        return creerSousParent(db, user, nouveau);
      });
      return reply
        .code(201)
        .send(avecOtp(cree, cree.id, await lireOtpProjets(pool, user, [cree.id])));
    } catch (err) {
      return traduire(err, reply);
    }
  });

  // Copie d'un projet ou d'un modèle (D-039) : 404 si la source est invisible, 400 si le corps est
  // invalide, 403 si l'utilisateur n'a pas le droit de copier (modèle : administrateur seul ;
  // source ordinaire : droit d'écriture ; source modèle : administrateur et chef). Puis les refus du projet
  // parent (§11.3, D-490) : 422 hors « Créer depuis un modèle », 404 invisible, 403 sans écriture, 422 clos.
  app.post<{ Params: { id: string } }>('/api/projets/:id/copie', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const user = request.user!;
    const acces = id === null ? null : await accesProjet(pool, user, id);
    if (!acces) return reply.code(404).send(introuvable);
    const body = copie.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const d = body.data;
    const autorise =
      user.role === 'administrateur' ||
      (!d.est_modele && estChef(user.role) && (acces.projet.est_modele || acces.peutEcrire));
    if (!autorise) return reply.code(403).send({ erreur: 'Interdit' });
    // Projet parent (§11.3, D-490) : seulement d'un modèle vers un projet ordinaire. La source et le parent sont
    // alors dans deux arbres distincts : la copie ne peut pas se parcourir elle-même.
    if (d.parent_id !== null) {
      if (!acces.projet.est_modele || d.est_modele) {
        return reply.code(422).send(arborescenceInvalide);
      }
      const v = await verdict(request, d.parent_id, true);
      if (v) return refuser(reply, v);
    }
    await entreControleEtEcriture?.('projet-copie');
    try {
      const { projet: cree, liensExternesNonCopies } = await transaction(pool, async (db) => {
        // SEC-169 (D-490) : l'auteur, chef de la copie, est relu et verrouillé avant la racine du parent
        if (!(await chefValide(db, user.id, d.est_modele, 'FOR KEY SHARE'))) {
          throw new ChefInvalide();
        }
        return sousParent(db, user, d.parent_id, () => copierProjet(db, user.id, acces.projet, d));
      });
      return reply.code(201).send({
        ...avecOtp(cree, cree.id, await lireOtpProjets(pool, user, [cree.id])),
        liens_externes_non_copies: liensExternesNonCopies,
      });
    } catch (err) {
      if (err instanceof DateHorsBornes) {
        return reply.code(422).send({ erreur: err.message });
      }
      return traduire(err, reply);
    }
  });

  app.patch<{ Params: { id: string } }>('/api/projets/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const user = request.user!;
    const body = modification.safeParse(request.body);
    if (id === null) return reply.code(404).send(introuvable);
    const v = await verdict(request, id, true);
    if (v) return refuser(reply, v);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const champs = Object.fromEntries(
      Object.entries(body.data).filter(([, v]) => v !== undefined),
    ) as Parameters<typeof modifierProjet>[3];
    // Un chef ne change pas le chef : seule la valeur déjà en place est acceptée (D-028).
    const projetActuel = (await accesProjet(pool, user, id))?.projet;
    const actuel = projetActuel?.chef_id;
    if (estChef(user.role) && champs.chef_id !== undefined && champs.chef_id !== actuel) {
      return reply.code(403).send({ erreur: 'Seul l’administrateur désigne le chef de projet' });
    }
    if (
      champs.chef_id !== undefined &&
      !(await chefValide(pool, champs.chef_id, projetActuel?.est_modele === true))
    ) {
      return reply.code(422).send({ erreur: 'Chef de projet invalide' });
    }
    if (champs.parent_id != null) {
      const vParent = await verdict(request, champs.parent_id, true);
      if (vParent) return refuser(reply, vParent);
    }
    await entreControleEtEcriture?.('projet-modification');
    try {
      const modifie = await transaction(pool, async (db) => {
        await verrouillerRacines(db, champs.parent_id != null ? [id, champs.parent_id] : [id]);
        if (champs.parent_id != null) await relireParent(db, user, champs.parent_id);
        // SEC-57 (D-420) : chef relu sous verrou dans la transaction (désactivation ou suppression concurrente)
        await verrouillerAuteur(db, user.id);
        if (
          champs.chef_id !== undefined &&
          !(await chefValide(
            db,
            champs.chef_id,
            projetActuel?.est_modele === true,
            'FOR KEY SHARE',
          ))
        ) {
          throw new ChefInvalide();
        }
        await entreControleEtEcriture?.('projet-modification-ecriture');
        const { rows } = await db.query<{ clos: boolean; parent_id: number | null }>(
          'SELECT clos, parent_id FROM projet WHERE id = $1',
          [id],
        );
        const avant = rows[0];
        // SPEC §8 « Demandes simultanées » point 3 : parent clos refusé avant toute écriture, donc avant le code en double.
        // Un projet déjà clos, ou clos par la même demande, peut y être rattaché (D-083 (7)).
        if (
          avant &&
          champs.parent_id != null &&
          champs.parent_id !== avant.parent_id &&
          !(champs.clos ?? avant.clos) &&
          (await projetClos(db, champs.parent_id))
        ) {
          throw new RefusCloture('parent_clos');
        }
        const apres = await modifierProjet(db, user.id, id, champs);
        // D-083 (1), (3) : seules les transitions sont contrôlées (D-083 (7)), après les refus existants.
        if (avant && apres) {
          if (champs.clos === true && !avant.clos && (await projetAEnfantsOuverts(db, id))) {
            throw new RefusCloture('enfants_ouverts');
          }
          const rouvert =
            champs.clos === false && avant.clos && (await projetOuAncetreClos(db, id, false));
          if (rouvert) throw new RefusCloture('parent_clos');
        }
        return apres;
      });
      // D-421 (point 35) : début, clôture ou parent modifiés : rattrapage du projet et de ses sous-projets
      if (
        modifie &&
        (champs.date_debut !== undefined ||
          champs.clos !== undefined ||
          champs.parent_id !== undefined)
      ) {
        await rattraperApres(
          pool,
          (aujourdhui ?? (() => jourParDefaut()))(),
          { projetsEtSousProjets: [id] },
          request.log,
        );
      }
      return (
        modifie && avecOtp(modifie, modifie.id, await lireOtpProjets(pool, user, [modifie.id]))
      );
    } catch (err) {
      return traduire(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/projets/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(introuvable);
    const v = await verdict(request, id, true);
    if (v) return refuser(reply, v);
    try {
      await transaction(pool, (db) => supprimerProjet(db, request.user!.id, id));
      return reply.code(204).send();
    } catch (err) {
      if (estReference(err)) {
        return reply.code(409).send({ erreur: 'Le projet a des sous-projets' });
      }
      throw err;
    }
  });
}
