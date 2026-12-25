import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { affecter, appel, type Acteur, type Corps } from './lot1-helpers.js';
import { creerMonde, tache } from './lot2a-helpers.js';
import { url } from './lot1-t2-helpers.js';
import { ecrireFeuille, imputer, j, lireFeuille, S2 } from './lot4a-helpers.js';

// Lot imputation-code (D-526) : SPEC §12.2 point 9, valeurs recopiées de son cas. IMC-1, IMC-2.

const EXPORT = '/api/imputations/export?du=2027-01-11&au=2027-01-17';

describe('code d’imputation là où on impute (D-526)', () => {
  const ctx = useTestApp(() => '2027-01-13');

  async function monde() {
    const m = await creerMonde(ctx);
    await affecter(ctx, m.autre.id, m.alice.id);
    const a = await tache(ctx, m.chef, m.projet.id, m.alice.id, 5, { nom: 'A' });
    const b = await tache(ctx, m.chef, m.projet.id, m.alice.id, 5, { nom: 'B' });
    const c = await tache(ctx, m.autreChef, m.autre.id, m.alice.id, 3, { nom: 'C' });
    const poser = async (qui: Acteur, chemin: string, corps: Corps) => {
      const r = await appel(ctx, qui).patch(chemin, corps);
      expect(r.statusCode, r.body).toBe(200);
    };
    await poser(m.admin, `/api/projets/${m.projet.id}`, { otp: 'OTP-P' });
    await poser(m.chef, url.activite(b.activite.id), { otp: 'OTP-B' });
    const lignes = [a, b, c].map((x, i) => ({
      assignation_id: x.assignation.id,
      imputations: [{ jour: j(11 + i), charge: 0.5 }],
    }));
    return { ...m, poser, lignes };
  }
  const codes = (f: { lignes: unknown[] }) =>
    Object.fromEntries(
      (f.lignes as { activite_nom: string; otp_effectif?: string | null }[]).map((l) => [
        l.activite_nom,
        l.otp_effectif,
      ]),
    );

  it('IMC-1 : feuille de temps : hérité, propre, absent ; écriture et validateur', async () => {
    const m = await monde();
    const attendu = { A: 'OTP-P', B: 'OTP-B', C: null };
    expect(codes(await lireFeuille(ctx, m.alice, S2))).toEqual(attendu);
    const ecrite = await ecrireFeuille(ctx, m.alice, S2, { lignes: m.lignes });
    expect(ecrite.statusCode, ecrite.body).toBe(200);
    expect(codes(ecrite.json() as { lignes: unknown[] })).toEqual(attendu);
    expect(ecrite.body).not.toContain('otp_source');
    expect(codes(await lireFeuille(ctx, m.admin, S2, m.alice.id))).toEqual(attendu);
    expect(codes(await lireFeuille(ctx, m.autreChef, S2, m.alice.id))).toEqual({ C: null });
  });

  it('IMC-2 : export des imputations : dernière colonne, libellé renommé, anglais', async () => {
    const m = await monde();
    await imputer(ctx, m.alice, S2, m.lignes);
    const colonne = async () => {
      const r = await appel(ctx, m.admin).get(EXPORT);
      expect(r.statusCode, r.body).toBe(200);
      const lignes = r.body.trimEnd().split('\r\n');
      return lignes.map((l) => l.split(';').slice(8));
    };
    const valeurs = [['OTP-P'], ['OTP-B'], ['']];
    expect(await colonne()).toEqual([["Code d'imputation"], ...valeurs]);
    await m.poser(m.admin, '/api/parametres', { libelles: { code_imputation: 'EOTP' } });
    expect(await colonne()).toEqual([['EOTP'], ...valeurs]);
    await m.poser(m.admin, '/api/parametres', { libelles: { code_imputation: null } });
    const langue = await appel(ctx, m.admin).patch('/api/auth/langue', { langue: 'en' });
    expect(langue.statusCode, langue.body).toBe(204);
    expect(await colonne()).toEqual([['Charge code'], ...valeurs]);
  });
});
