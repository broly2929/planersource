// Lot libelles (D-400) : libellés renommables, API des paramètres (SPEC §8 « Paramètres (param, D-374) » point 10),
// LIB-1 à LIB-6. Valeurs : défauts du point 10 a et b ; « Actual », « ETC » et « OTP » : demande du porteur (2026-12-07).
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { LEADER } from './droits-helpers.js';
import { creerActeur } from './lot1-helpers.js';
import {
  creerActeurs,
  lecturesParametres,
  lire,
  patcher,
  publique,
  refusParametres,
} from './parametres-helpers.js';

const DEFAUTS = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
};

describe('Libellés renommables (SPEC §8 point 10)', () => {
  const ctx = useTestApp(() => '2027-02-15');
  const colonne = async (): Promise<unknown> =>
    (await ctx.pool.query('SELECT libelles FROM parametres WHERE id = 1')).rows[0].libelles;
  const historique = async (qui: { cookie: string }) =>
    (
      (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/historique?entite=parametres',
          headers: { cookie: qui.cookie },
        })
      ).json() as { champ: string; ancienne_valeur: unknown; nouvelle_valeur: unknown }[]
    )
      .filter((e) => e.champ === 'libelles')
      .reverse();

  it('LIB-1-r1 : sans libellé enregistré, la lecture publique et la lecture administrateur rendent les trois défauts ; ETag stable', async () => {
    const { adm } = await creerActeurs(ctx);
    expect(await colonne()).toBeNull();
    const a = await publique(ctx);
    expect(a.statusCode).toBe(200);
    expect(a.json().libelles).toEqual(DEFAUTS);
    expect((await lire(ctx, adm)).json().libelles).toEqual(DEFAUTS);
    const b = await publique(ctx);
    expect(b.headers['etag']).toBe(a.headers['etag']);
    expect((await publique(ctx, { 'if-none-match': String(a.headers['etag']) })).statusCode).toBe(
      304,
    );
  });

  it('LIB-2-r1 : `PATCH` de deux libellés (rognés) : 200, effectifs rendus, colonne ne portant que les propres, cache invalidé, historique', async () => {
    const { adm } = await creerActeurs(ctx);
    await publique(ctx);
    const r = await patcher(ctx, adm, { libelles: { realise: '  Actual ', reste: 'ETC' } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().libelles).toEqual({ ...DEFAUTS, realise: 'Actual', reste: 'ETC' });
    expect(await colonne()).toEqual({ realise: 'Actual', reste: 'ETC' });
    const p = await publique(ctx);
    expect(p.json().libelles).toEqual({ ...DEFAUTS, realise: 'Actual', reste: 'ETC' });
    expect((await lire(ctx, adm)).json().libelles).toEqual(p.json().libelles);
    expect(await historique(adm)).toEqual([
      expect.objectContaining({
        ancienne_valeur: null,
        nouvelle_valeur: { realise: 'Actual', reste: 'ETC' },
      }),
    ]);
    // Une lecture publique ne relit pas la table (le cache a été rempli par la lecture précédente).
    expect(await lecturesParametres(() => publique(ctx))).toBe(0);
  });

  it('LIB-3-r1 : fusion clé par clé, `null` rétablit un défaut, libellé égal au défaut rangé comme absent, `libelles: null` rétablit les trois', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { libelles: { realise: 'Actual', reste: 'ETC' } });
    const r = await patcher(ctx, adm, { libelles: { code_imputation: 'OTP' } });
    expect(r.json().libelles).toEqual({
      realise: 'Actual',
      reste: 'ETC',
      code_imputation: 'OTP',
      terminaison: 'Terminaison',
    });
    expect(await colonne()).toEqual({ realise: 'Actual', reste: 'ETC', code_imputation: 'OTP' });
    await patcher(ctx, adm, { libelles: { reste: null } });
    expect(await colonne()).toEqual({ realise: 'Actual', code_imputation: 'OTP' });
    // Égal au défaut (casse comprise) : rangé comme absent.
    await patcher(ctx, adm, { libelles: { realise: 'Réalisé' } });
    expect(await colonne()).toEqual({ code_imputation: 'OTP' });
    // Les autres champs du PATCH sont indépendants des libellés.
    const m = await patcher(ctx, adm, { monnaie: 'USD' });
    expect(m.json().libelles).toEqual({ ...DEFAUTS, code_imputation: 'OTP' });
    const t = await patcher(ctx, adm, { libelles: null });
    expect(t.statusCode).toBe(200);
    expect(t.json().libelles).toEqual(DEFAUTS);
    expect(await colonne()).toBeNull();
    expect((await publique(ctx)).json().libelles).toEqual(DEFAUTS);
  });

  it('LIB-4 : 400 (vide, espaces seuls, 41 caractères, CR, LF, NUL, non texte, clé inconnue, tableau), base inchangée ; 40 caractères acceptés', async () => {
    const { adm } = await creerActeurs(ctx);
    const faux: [string, unknown][] = [
      ['vide', { realise: '' }],
      ['espaces seuls', { reste: '   ' }],
      ['41 caractères', { realise: 'A'.repeat(41) }],
      ['41 points de code', { realise: '😀'.repeat(41) }],
      ['CR', { realise: 'A\rB' }],
      ['LF', { code_imputation: 'A\nB' }],
      ['CR en fin', { reste: 'A\r' }],
      ['NUL', { reste: 'A\0B' }],
      ['nombre', { realise: 12 }],
      ['booléen', { realise: true }],
      ['objet', { realise: {} }],
      ['clé inconnue', { autre: 'X' }],
      ['tableau', ['Actual']],
      ['chaîne', 'Actual'],
      ['vide + valide', { realise: '', reste: 'ETC' }],
    ];
    for (const [libelle, libelles] of faux) {
      await refusParametres(ctx, 400, () => patcher(ctx, adm, { libelles }), libelle);
    }
    expect(await colonne()).toBeNull();
    const ok = await patcher(ctx, adm, { libelles: { realise: 'A'.repeat(40) } });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(await colonne()).toEqual({ realise: 'A'.repeat(40) });
  });

  it('LIB-5 : 422 `libelles_doublon` (même libellé sans la casse, ou égal au défaut d’un autre), base inchangée', async () => {
    const { adm } = await creerActeurs(ctx);
    const attendu = { erreur: 'Libellés en double', code: 'libelles_doublon' };
    for (const [libelle, libelles] of [
      ['sans la casse', { realise: 'actual', reste: 'ACTUAL' }],
      ['égal au défaut d’un autre', { realise: 'Reste' }],
      ['défaut d’un autre sans la casse', { reste: "CODE D'IMPUTATION" }],
      ['trois égaux', { realise: 'X', reste: 'x', code_imputation: 'X' }],
    ] as [string, unknown][]) {
      const r = await refusParametres(ctx, 422, () => patcher(ctx, adm, { libelles }), libelle);
      expect(r.json(), libelle).toEqual(attendu);
    }
    // Après un enregistrement, le doublon se mesure sur les libellés effectifs (fusion).
    await patcher(ctx, adm, { libelles: { reste: 'ETC' } });
    const r = await refusParametres(ctx, 422, () =>
      patcher(ctx, adm, { libelles: { realise: 'etc' } }),
    );
    expect(r.json()).toEqual(attendu);
    expect(await colonne()).toEqual({ reste: 'ETC' });
  });

  it('LIB-6 : droits : 401 sans session, 403 pour chef de projet, ressource et leader métier avant le 400, base inchangée ; lecture publique sans session', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    const valide = { libelles: { realise: 'Actual' } };
    const invalide = { libelles: { realise: '' } };
    await refusParametres(ctx, 401, () => patcher(ctx, undefined, valide), 'anonyme');
    await refusParametres(ctx, 401, () => patcher(ctx, undefined, invalide), 'anonyme invalide');
    for (const [nom, qui] of [
      ['chef', chef],
      ['ressource', res],
    ] as const) {
      await refusParametres(ctx, 403, () => patcher(ctx, qui, valide), nom);
      await refusParametres(ctx, 403, () => patcher(ctx, qui, invalide), `${nom} invalide`);
    }
    const leader = await creerActeur(ctx, 'leader@param.fr', LEADER);
    await refusParametres(ctx, 403, () => patcher(ctx, leader, valide), 'leader métier');
    expect((await publique(ctx)).statusCode).toBe(200);
    expect((await patcher(ctx, adm, valide)).statusCode).toBe(200);
    expect(await colonne()).toEqual({ realise: 'Actual' });
  });
});
