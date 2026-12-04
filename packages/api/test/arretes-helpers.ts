// Lot arretes-3 (D-341) : monde de SPEC §12.7 point 16 pour les arrêtés. Le dernier calcul est posé APRÈS toute
// entrée d'historique (choix à ratifier de D-341 : la SPEC écrit « antérieur », mais ARE-1 attend « planning non
// recalculé : non » pour PT et Q, ce que la règle du point 11 ne donne que si le calcul suit l'historique).
import type { TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  creerMondeMesures,
  J_FEVRIER,
  sansEffet,
  type MondeMesures,
} from './mesures-helpers.js';

export { appel, J_FEVRIER, sansEffet };
export type { MondeMesures };

/** Dernier calcul réussi, daté de maintenant : postérieur à tout l'historique déjà écrit. */
export async function poserDernierCalcul(ctx: TestCtx): Promise<void> {
  await ctx.pool.query(
    `INSERT INTO dernier_calcul (id, date, utilisateur_id, d0) VALUES (true, clock_timestamp(), NULL, '2027-01-01')
     ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date`,
  );
}

export async function mondeArretes(ctx: TestCtx): Promise<MondeMesures> {
  const m = await creerMondeMesures(ctx);
  await poserDernierCalcul(ctx);
  return m;
}

export interface ArreteResume {
  id: number;
  nom: string;
  date_arrete: string;
  cree_le: string;
  auteur: { id: number; nom: string };
}

/** POST /api/arretes, 201 attendu. */
export async function enregistrer(
  ctx: TestCtx,
  qui: Acteur,
  nom = 'Février',
  date = J_FEVRIER,
): Promise<ArreteResume> {
  const r = await appel(ctx, qui).post('/api/arretes', { nom, date_arrete: date });
  if (r.statusCode !== 201) throw new Error(`POST /api/arretes : ${r.statusCode} ${r.body}`);
  return r.json() as ArreteResume;
}

export const BOM = '﻿';
export const fichier = (lignes: string[]) => `${BOM}${lignes.join('\r\n')}\r\n`;
