import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  appel,
  DISPONIBLE_2027,
  jeuExemple,
  LEADER,
  MOIS_2027,
  sansEffet,
  utilisateur,
} from './vues-charge-helpers.js';

/*
 * Lot plan-de-charge-detail (D-317), brique 3 : présélections de `GET /api/plan-de-charge` et de son export
 * (SPEC §7 « Vues de charge », points 3, 4 et 7). Fichier attendu recopié de l'exemple du point 7.
 */

const BOM = '﻿';
const ENTETE =
  'Ressource;Équipe;Ligne;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027';

/** Mois à zéro sauf janvier. */
const janvier = (reel: number, planifie: number) =>
  MOIS_2027.map((mois, i) =>
    i === 0
      ? { mois, reel, planifie, charge: reel + planifie }
      : { mois, reel: 0, planifie: 0, charge: 0 },
  );

describe('Vues de charge : présélections (D-317, brique 3)', () => {
  const ctx = useTestApp();

  it('VCP-1 : `vue` invalide : 400 sur la lecture et l’export, base inchangée ; 401 et 403 d’abord', async () => {
    const j = await jeuExemple(ctx);
    for (const route of ['/api/plan-de-charge', '/api/plan-de-charge/export']) {
      for (const vue of ['x', 'Synthese', 'detail', '', 'detail-activite,synthese']) {
        const r = await sansEffet(
          ctx,
          400,
          () => appel(ctx, j.admin).get(`${route}?debut=2027-01&vue=${vue}`),
          `${route} ${vue}`,
        );
        expect(r.json()).toEqual({ erreur: 'Données invalides' });
      }
      await sansEffet(ctx, 401, () => appel(ctx).get(`${route}?debut=2027-01&vue=x`), route);
      const r = await sansEffet(
        ctx,
        403,
        () => appel(ctx, j.alice).get(`${route}?debut=2027-01&vue=x`),
        route,
      );
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
  });

  it('VCP-2 : `vue` absent et `vue=synthese` : même corps (JSON et CSV), même nom de fichier', async () => {
    const j = await jeuExemple(ctx);
    const lecture = (q: string) => appel(ctx, j.admin).get(`/api/plan-de-charge?debut=2027-01${q}`);
    const a = await lecture('');
    const b = await lecture('&vue=synthese');
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(b.body).toBe(a.body);
    const exp = (q: string) =>
      appel(ctx, j.admin).get(`/api/plan-de-charge/export?debut=2027-01${q}`);
    const c = await exp('');
    const d = await exp('&vue=synthese');
    expect(d.statusCode).toBe(200);
    expect(d.body).toBe(c.body);
    expect(d.headers['content-disposition']).toBe(
      'attachment; filename="plan-de-charge-2027-01.csv"',
    );
  });

  it('VCP-3 : export « Détail par activité » : fichier exact de l’exemple du point 7', async () => {
    const j = await jeuExemple(ctx);
    const res = await appel(ctx, j.admin).get(
      '/api/plan-de-charge/export?debut=2027-01&vue=detail-activite',
    );
    expect(res.statusCode, res.body).toBe(200);
    const attendu = [
      ENTETE,
      'Alice;Dev;Charge;21,5;0;0;0;0;0;0;0;0;0;0;0',
      'Alice;Dev;Disponible;21;20;23;22;21;22;22;22;22;21;22;23',
      'Alice;Dev;Écart;-0,5;20;23;22;21;22;22;22;22;21;22;23',
      'Alice;Dev;P1 · Projet un;2;0;0;0;0;0;0;0;0;0;0;0',
      'Alice;Dev;P1 · 1 Analyse;1,5;0;0;0;0;0;0;0;0;0;0;0',
      'Alice;Dev;P1 · 2 Recette;0,5;0;0;0;0;0;0;0;0;0;0;0',
      'Alice;Dev;P2 · Projet deux;19,5;0;0;0;0;0;0;0;0;0;0;0',
      'Alice;Dev;P2 · 1 Développement;19,5;0;0;0;0;0;0;0;0;0;0;0',
    ];
    expect(res.body).toBe(`${BOM}${attendu.join('\r\n')}\r\n`);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="plan-de-charge-detail-2027-01.csv"',
    );
  });

  it('VCP-4 : lecture `vue=detail-activite` : clés exactes et valeurs de l’exemple', async () => {
    const j = await jeuExemple(ctx);
    const res = await appel(ctx, j.admin).get(
      '/api/plan-de-charge?debut=2027-01&vue=detail-activite',
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      mois: MOIS_2027,
      ressources: [
        {
          ressource_id: j.alice.id,
          nom: 'Alice',
          actif: true,
          equipe_id: j.dev,
          mois: MOIS_2027.map((mois, i) =>
            i === 0
              ? { mois, disponible: 21, reel: 0.5, planifie: 21, charge: 21.5, ecart: -0.5 }
              : {
                  mois,
                  disponible: DISPONIBLE_2027[i],
                  reel: 0,
                  planifie: 0,
                  charge: 0,
                  ecart: DISPONIBLE_2027[i],
                },
          ),
          projets: [
            {
              projet_id: j.p1.id,
              code: 'P1',
              nom: 'Projet un',
              mois: janvier(0.5, 1.5),
              activites: [
                {
                  element_id: j.analyse.element_id,
                  wbs: '1',
                  nom: 'Analyse',
                  mois: janvier(0, 1.5),
                },
                {
                  element_id: j.recette.element_id,
                  wbs: '2',
                  nom: 'Recette',
                  mois: janvier(0.5, 0),
                },
              ],
            },
            {
              projet_id: j.p2.id,
              code: 'P2',
              nom: 'Projet deux',
              mois: janvier(0, 19.5),
              activites: [
                {
                  element_id: j.dvt.element_id,
                  wbs: '1',
                  nom: 'Développement',
                  mois: janvier(0, 19.5),
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('VCP-5 : leader métier : détail lu et exporté, aucune clé ni colonne de montant', async () => {
    const j = await jeuExemple(ctx);
    const leader = await utilisateur(ctx, 'Leader', LEADER, { ressource: false });
    const admin = await appel(ctx, j.admin).get(
      '/api/plan-de-charge?debut=2027-01&vue=detail-activite',
    );
    const lu = await appel(ctx, leader).get(
      '/api/plan-de-charge?debut=2027-01&vue=detail-activite',
    );
    expect(lu.statusCode, lu.body).toBe(200);
    expect(lu.body).toBe(admin.body);
    expect(lu.body).not.toMatch(/cout|taux|vendu|marge|montant/i);
    const projets = (lu.json() as { ressources: { projets: { activites: { nom: string }[] }[] }[] })
      .ressources[0]!.projets;
    expect(projets.map((p) => p.activites.map((x) => x.nom))).toEqual([
      ['Analyse', 'Recette'],
      ['Développement'],
    ]);
    const fichier = await appel(ctx, leader).get(
      '/api/plan-de-charge/export?debut=2027-01&vue=detail-activite',
    );
    expect(fichier.statusCode, fichier.body).toBe(200);
    expect(fichier.body.split('\r\n')[0]).toBe(`${BOM}${ENTETE}`);
    expect(fichier.body).toContain('Alice;Dev;P1 · 1 Analyse;1,5;');
    expect(fichier.body).not.toMatch(/€|Coût|Taux|Vendu|Marge/);
  });
});
