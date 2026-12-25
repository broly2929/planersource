import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppDeps } from '../app.js';
import { lireJalonsProjets, maturites } from '../charge/jalons-sur-mesure.js';
import { lireSurMesure } from '../charge/lecture-sur-mesure.js';
import {
  construireSurMesure,
  exportSurMesure,
  idFiltre,
  lireDefinition,
  MAX_LIGNES,
  type Definition,
  type TableauSurMesure,
} from '../charge/sur-mesure.js';
import { enInstantane } from '../db/transaction.js';
import { produireCsv } from '../export/csv.js';
import { enteteFichier } from '../export/nom-fichier.js';
import { creerFileAttente } from '../file-attente.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { libellesDans, textesRequete } from '../langue/serveur.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { requireLecteurProjets } from './acces.js';

/** Lectures simultanées au plus : « Toute la durée » lit toutes les imputations (SEC-190, D-520). */
const LECTURES_ENSEMBLE = 3;

type Requete = { Querystring: Record<string, unknown> };

/**
 * Pilotage sur mesure (SPEC §12.8 points 5 à 8, D-508) : tableau et export, lecture seule. Ordre des refus : 401, 403
 * (tout rôle qui ne lit pas de projets), 400, 422.
 */
export function surMesureRoutes(app: FastifyInstance, { pool, aujourdhui }: AppDeps): void {
  const file = creerFileAttente(LECTURES_ENSEMBLE);
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  const opts = { preHandler: requireLecteurProjets };

  const lire = async (
    request: FastifyRequest<Requete>,
  ): Promise<
    | { definition: Definition; jour: string; tableau: TableauSurMesure }
    | { statut: 400 | 422; refus: { erreur: string; code?: string } }
  > => {
    const definition = lireDefinition(request.query);
    if (!definition) return { statut: 400, refus: { erreur: 'Données invalides' } };
    const jour = jourDuServeur();
    const { exercice_debut: debut } = await app.parametres.lire();
    const { faits, ref } = await file(
      () => enInstantane(pool, (db) => lireSurMesure(db, request.user!, definition, jour, debut)),
      () => request.raw.socket.destroyed,
    );
    const tableau = construireSurMesure(faits, ref, definition);
    if (tableau === 'trop_de_colonnes') {
      return { statut: 422, refus: { erreur: 'Trop de colonnes', code: 'trop_de_colonnes' } };
    }
    return { definition, jour, tableau };
  };
  const refuser = (reply: FastifyReply, r: { statut: number; refus: object }) =>
    reply.code(r.statut).send(r.refus);

  app.get<Requete>('/api/pilotage/sur-mesure', opts, async (request, reply) => {
    const r = await lire(request);
    if ('statut' in r) return refuser(reply, r);
    const { lignes, ...reste } = r.tableau;
    return {
      date_lecture: r.jour,
      ...reste,
      lignes: lignes.slice(0, MAX_LIGNES),
      nb_lignes: lignes.length,
    };
  });

  // Maturités proposées à l'écran pour le filtre des jalons (point 14).
  app.get<Requete>('/api/pilotage/sur-mesure/jalons', opts, async (request, reply) => {
    const { projet: brut } = request.query;
    const projet = brut === undefined ? undefined : idFiltre(brut);
    if (projet === null) return reply.code(400).send({ erreur: 'Données invalides' });
    return { maturites: maturites(await enInstantane(pool, lireJalonsProjets), projet) };
  });

  app.get<Requete>('/api/pilotage/sur-mesure/export', opts, async (request, reply) => {
    const r = await lire(request);
    if ('statut' in r) return refuser(reply, r);
    const parametres = await app.parametres.lire();
    const textes = textesRequete(request.user!, parametres);
    const { code_imputation: code } = libellesDans(textes, libellesDeEtat(parametres));
    const { entetes, lignes } = exportSurMesure(
      r.tableau,
      r.definition,
      parametres.exercice_debut,
      textes,
      code,
    );
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', enteteFichier(`pilotage-sur-mesure-${r.jour}.csv`))
      .send(produireCsv(entetes, lignes));
  });
}
