// Lot param-1 (D-376) : monnaie des bilans (arrêtés) (SPEC §8 « Paramètres (param, D-374) » point 4), MON-7 à MON-9.
// Valeurs : export de l'arrêté de SPEC §12.7 point 16 (ARE-1), en-têtes « Réalisé (€) » → « Réalisé (<symbole>) ».
import { describe, expect, it } from 'vitest';
import {
  appel,
  enregistrer,
  J_FEVRIER,
  mondeArretes,
  type MondeMesures,
} from './arretes-helpers.js';
import { useTestApp } from './helpers.js';
import { lecturesParametres, patcher, publique } from './parametres-helpers.js';

const ENTETE_EUR =
  'Projet;OTP;Activité;Ressource;Mois;Réalisé (j);Dont non validé (j);Reste (j);Terminaison (j);Réalisé (€);Dont non validé (€);Reste (€);Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé';

describe('Monnaie des bilans (SPEC §8 point 4)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const premiereLigne = (corps: string) => corps.replace(/^﻿/, '').split('\r\n')[0];

  it('MON-7 : monnaie écrite à l’enregistrement, gardée après changement de l’instance ; GET /api/arretes/:id : clé monnaie', async () => {
    const m = await monde();
    const eur = await enregistrer(ctx, m.adm, 'Bilan EUR');
    expect((await patcher(ctx, m.adm, { monnaie: 'USD' })).statusCode).toBe(200);
    const usd = await enregistrer(ctx, m.adm, 'Bilan USD');
    expect((await patcher(ctx, m.adm, { monnaie: 'GBP' })).statusCode).toBe(200);
    const lecture = async (id: number) =>
      (await appel(ctx, m.adm).get(`/api/arretes/${id}?debut=2027-01`)).json() as Record<
        string,
        unknown
      >;
    const a = await lecture(eur.id);
    const b = await lecture(usd.id);
    expect(a['monnaie']).toBe('EUR');
    expect(b['monnaie']).toBe('USD');
    expect(a['arrete']).not.toHaveProperty('monnaie'); // clé de premier niveau, pas dans l'objet arrete
    const { rows } = await ctx.pool.query('SELECT nom, monnaie FROM arrete ORDER BY id');
    expect(rows).toEqual([
      { nom: 'Bilan EUR', monnaie: 'EUR' },
      { nom: 'Bilan USD', monnaie: 'USD' },
    ]);
    // Enregistrer un bilan lit la monnaie en mémoire, pas en base.
    await publique(ctx);
    const n = await lecturesParametres(() => enregistrer(ctx, m.adm, 'Bilan GBP'));
    expect(n).toBe(0);
    expect(
      (await ctx.pool.query('SELECT monnaie FROM arrete ORDER BY id DESC LIMIT 1')).rows[0].monnaie,
    ).toBe('GBP');
  });

  it('MON-8 : export du bilan : en-têtes avec le symbole du bilan, pas celui de l’instance ; EUR identique à l’octet', async () => {
    const m = await monde();
    const eur = await enregistrer(ctx, m.adm, 'Bilan EUR');
    const exportEur = (await appel(ctx, m.adm).get(`/api/arretes/${eur.id}/export`)).body;
    expect(premiereLigne(exportEur)).toBe(ENTETE_EUR);
    await patcher(ctx, m.adm, { monnaie: 'USD' });
    const usd = await enregistrer(ctx, m.adm, 'Bilan USD');
    await patcher(ctx, m.adm, { monnaie: 'PLN' });
    const exportUsd = (await appel(ctx, m.adm).get(`/api/arretes/${usd.id}/export`)).body;
    expect(premiereLigne(exportUsd)).toBe(ENTETE_EUR.replace(/\(€\)/g, '($US)'));
    // Seul l'en-tête change : les lignes sont identiques à celles du bilan en EUR.
    expect(exportUsd.split('\r\n').slice(1)).toEqual(exportEur.split('\r\n').slice(1));
    // Le bilan en EUR, relu sous une instance en PLN : inchangé à l'octet.
    expect((await appel(ctx, m.adm).get(`/api/arretes/${eur.id}/export`)).body).toBe(exportEur);
  });

  it('MON-9 : bilan existant sans monnaie : EUR', async () => {
    const m = await monde();
    const { rows } = await ctx.pool.query(
      `INSERT INTO arrete (nom, date_arrete, auteur_id, auteur_nom)
       VALUES ('Ancien', '2027-02-01', $1, 'Adm') RETURNING id, monnaie`,
      [m.adm.id],
    );
    expect(rows[0].monnaie).toBe('EUR');
  });
});
