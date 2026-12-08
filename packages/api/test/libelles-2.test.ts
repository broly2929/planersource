// Lot libelles-2 (D-401) : validation des libellés, caractères de contrôle et de format Unicode (SPEC §8 point 10 b,
// modifié par D-401), LIB-12.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { creerActeurs, patcher, refusParametres } from './parametres-helpers.js';

describe('Libellés : caractères invisibles (SPEC §8 point 10 b, D-401)', () => {
  const ctx = useTestApp(() => '2027-02-15');
  const colonne = async (): Promise<unknown> =>
    (await ctx.pool.query('SELECT libelles FROM parametres WHERE id = 1')).rows[0].libelles;
  const nbHistorique = async (): Promise<number> =>
    (
      await ctx.pool.query(
        "SELECT count(*)::int AS n FROM historique WHERE entite = 'parametres' AND champ = 'libelles'",
      )
    ).rows[0].n;

  it('LIB-12-r1 : U+200B, U+202E, U+0007, U+FEFF refusés en 400, base et historique inchangés ; « Réalisé ’26 » accepté', async () => {
    const { adm } = await creerActeurs(ctx);
    const faux: [string, unknown][] = [
      ['U+200B au milieu', { realise: 'Act\u200Bual' }],
      ['U+200B en tête', { reste: '\u200BETC' }],
      ['U+200B en fin', { code_imputation: 'OTP\u200B' }],
      ['U+202E', { realise: 'Act\u202Eual' }],
      ['U+0007', { reste: 'ET\u0007C' }],
      ['U+FEFF', { code_imputation: '\uFEFFOTP' }],
      ['U+200B avec un libellé valide', { realise: 'Actual', reste: 'E\u200BTC' }],
    ];
    for (const [libelle, libelles] of faux) {
      const r = await refusParametres(ctx, 400, () => patcher(ctx, adm, { libelles }), libelle);
      expect(r.json(), libelle).toEqual({ erreur: 'Données invalides' });
    }
    expect(await colonne()).toBeNull();
    expect(await nbHistorique()).toBe(0);
    const ok = await patcher(ctx, adm, {
      libelles: { realise: 'Réalisé ’26', code_imputation: "Código d'imputação" },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(await colonne()).toEqual({
      realise: 'Réalisé ’26',
      code_imputation: "Código d'imputação",
    });
  });
});
