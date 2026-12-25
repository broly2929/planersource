import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { estDoublon, estReference } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import {
  creerCalendrier,
  lireCalendrier,
  lireCalendriers,
  modifierCalendrier,
  RefusProfil,
  supprimerCalendrier,
} from '../planning/calendriers.js';
import { feriesDuPays, PAYS } from '../planning/feries-pays.js';
import { identifiant } from '../planning/identifiant.js';
import type { AppDeps } from '../app.js';
import { requireAdmin, requireUser } from './acces.js';
import { nomCorps, TEXTE_COURT_MAX } from './corps-communs.js';

const jours = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .transform((j) => [...new Set(j)].sort((a, b) => a - b));

// Congés prévisionnels (D-441, SPEC §4 « Congés prévisionnels » point 1) : 0 à 366, 2 décimales au plus.
const congesAnnuels = z
  .number()
  .min(0)
  .max(366)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6);
// Années 2000 à 2099 (SEC-151) : l'année 0000 passait zod et finissait en 500 côté base.
const congesConnus = z.iso
  .date()
  .refine((d) => d >= '2000-01-01' && d <= '2099-12-31')
  .nullable();

// Profil de congés (D-496, SPEC §4 « Profil de congés » points 1 et 2) : « MM-JJ », 29 février admis (2000 bissextile).
const jourAnnee = z
  .string()
  .regex(/^\d{2}-\d{2}$/)
  .refine((v) => z.iso.date().safeParse(`2000-${v}`).success);
const profilConges = z
  .array(
    z.strictObject({ du: jourAnnee, au: jourAnnee, jours: congesAnnuels.refine((v) => v > 0) }),
  )
  .max(12);

const creation = z.strictObject({
  nom: nomCorps,
  jours_travailles: jours.default([1, 2, 3, 4, 5]),
  conges_annuels: congesAnnuels.optional(),
  conges_connus_jusqu_au: congesConnus.optional(),
  profil_conges: profilConges.optional(),
});
// sans défaut : un champ absent n'est pas modifié (creation.partial() conserverait le défaut des jours)
const modification = z
  .strictObject({
    nom: creation.shape.nom,
    jours_travailles: jours,
    conges_annuels: congesAnnuels,
    conges_connus_jusqu_au: congesConnus,
    profil_conges: profilConges,
  })
  .partial();
const ferie = z.strictObject({
  jour: z.iso.date(),
  libelle: z.string().max(TEXTE_COURT_MAX).default(''),
});
// Pré-remplissage par pays (D-444, SPEC §4 « Jours fériés pré-remplis par pays » point 1) : 11 années au plus.
const annee = z.number().int().min(2000).max(2099);
const preRemplissage = z
  .strictObject({ pays: z.enum(PAYS), de: annee, a: annee })
  .refine((c) => c.de <= c.a && c.a - c.de <= 10);

/** 422 d'un profil impossible (D-496) ; toute autre erreur est relancée. */
function refusProfil(err: unknown, reply: FastifyReply) {
  if (err instanceof RefusProfil) {
    return reply.code(422).send({ erreur: 'Profil de congés impossible', code: err.code });
  }
  throw err;
}

export function calendriersRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const lecture = { preHandler: requireUser };
  const ecriture = { preHandler: requireAdmin };
  const invalide = { erreur: 'Données invalides' };
  const introuvable = { erreur: 'Calendrier introuvable' };

  app.get('/api/calendriers', lecture, async () => lireCalendriers(pool));

  app.get<{ Params: { id: string } }>('/api/calendriers/:id', lecture, async (request, reply) => {
    const id = identifiant(request.params.id);
    const cal = id === null ? null : await lireCalendrier(pool, id);
    return cal ?? reply.code(404).send(introuvable);
  });

  app.post('/api/calendriers', ecriture, async (request, reply) => {
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const cree = await transaction(pool, (db) =>
        creerCalendrier(db, request.user!.id, body.data),
      );
      return reply.code(201).send(cree);
    } catch (err) {
      return refusProfil(err, reply);
    }
  });

  app.patch<{ Params: { id: string } }>(
    '/api/calendriers/:id',
    ecriture,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(introuvable);
      const body = modification.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      try {
        const modifie = await transaction(pool, (db) =>
          modifierCalendrier(db, request.user!.id, id, body.data),
        );
        return modifie ?? reply.code(404).send(introuvable);
      } catch (err) {
        return refusProfil(err, reply);
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/calendriers/:id',
    ecriture,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(introuvable);
      try {
        const supprime = await transaction(pool, (db) =>
          supprimerCalendrier(db, request.user!.id, id),
        );
        if (!supprime) return reply.code(404).send(introuvable);
        return reply.code(204).send();
      } catch (err) {
        if (estReference(err)) {
          return reply
            .code(409)
            .send({ erreur: 'Calendrier par défaut ou utilisé : suppression refusée' });
        }
        throw err;
      }
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/calendriers/:id/feries',
    ecriture,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(introuvable);
      const body = ferie.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      if (!(await lireCalendrier(pool, id))) return reply.code(404).send(introuvable);
      try {
        await pool.query(
          'INSERT INTO calendrier_ferie (calendrier_id, jour, libelle) VALUES ($1, $2, $3)',
          [id, body.data.jour, body.data.libelle],
        );
      } catch (err) {
        if (estDoublon(err)) return reply.code(409).send({ erreur: 'Jour férié déjà présent' });
        throw err;
      }
      return reply.code(201).send(body.data);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/calendriers/:id/feries/pre-remplir',
    ecriture,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(introuvable);
      const body = preRemplissage.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      const { pays, de, a } = body.data;
      const jours: string[] = [];
      const libelles: string[] = [];
      const annees_incompletes: number[] = [];
      for (let y = de; y <= a; y += 1) {
        const { feries, complet } = feriesDuPays(pays, y);
        if (!complet) annees_incompletes.push(y);
        for (const f of feries) {
          jours.push(f.jour);
          libelles.push(f.libelle);
        }
      }
      const resultat = await transaction(pool, async (db) => {
        // Verrou du calendrier : une suppression concurrente attend la fin de l'ajout.
        const cal = await db.query('SELECT 1 FROM calendrier WHERE id = $1 FOR UPDATE', [id]);
        if (!cal.rowCount) return null;
        const res = await db.query(
          `INSERT INTO calendrier_ferie (calendrier_id, jour, libelle)
           SELECT $1, j, l FROM unnest($2::date[], $3::text[]) AS t(j, l)
           ON CONFLICT (calendrier_id, jour) DO NOTHING`,
          [id, jours, libelles],
        );
        return res.rowCount ?? 0;
      });
      if (resultat === null) return reply.code(404).send(introuvable);
      return {
        ajoutes: resultat,
        deja_presents: jours.length - resultat,
        annees_incompletes,
      };
    },
  );

  app.delete<{ Params: { id: string; jour: string } }>(
    '/api/calendriers/:id/feries/:jour',
    ecriture,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(introuvable);
      const jour = z.iso.date().safeParse(request.params.jour);
      if (!jour.success) return reply.code(400).send(invalide);
      const res = await pool.query(
        'DELETE FROM calendrier_ferie WHERE calendrier_id = $1 AND jour = $2',
        [id, jour.data],
      );
      if (!res.rowCount) return reply.code(404).send({ erreur: 'Jour férié introuvable' });
      return reply.code(204).send();
    },
  );
}
