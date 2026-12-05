// Lot param-1 (D-376) : bandeau d'information (SPEC §8 « Paramètres (param, D-374) » points 0 et 5), BAN-1 à BAN-5.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  creerActeurs,
  lecturesParametres,
  lire,
  patcher,
  publique,
  refusParametres,
} from './parametres-helpers.js';

let jour = '2027-02-15';

describe("Bandeau d'information (SPEC §8 point 5)", () => {
  const ctx = useTestApp(() => jour);
  jour = '2027-02-15';

  it('BAN-1 : texte : espaces retirés, 150 points de code, 151 refusé, CR ou LF refusé, vide refusé, null efface', async () => {
    jour = '2027-02-15';
    const { adm } = await creerActeurs(ctx);
    expect(
      (await patcher(ctx, adm, { bandeau_texte: '  Maintenance ce soir  ' })).json(),
    ).toMatchObject({
      bandeau_texte: 'Maintenance ce soir',
    });
    expect((await patcher(ctx, adm, { bandeau_texte: '😀'.repeat(150) })).statusCode).toBe(200);
    const refus = (corps: object, l: string) =>
      refusParametres(ctx, 400, () => patcher(ctx, adm, corps), l);
    await refus({ bandeau_texte: '😀'.repeat(150) + 'x' }, '151');
    await refus({ bandeau_texte: 'a\nb' }, 'LF');
    await refus({ bandeau_texte: 'a\rb' }, 'CR');
    await refus({ bandeau_texte: '   ' }, 'vide après retrait');
    await refus({ bandeau_texte: '' }, 'chaîne vide');
    await refus({ bandeau_texte: 5 }, 'type faux');
    expect((await patcher(ctx, adm, { bandeau_texte: null })).json()).toMatchObject({
      bandeau_texte: null,
    });
  });

  it('BAN-2 : fin : date AAAA-MM-JJ valide seulement (2027-02-30 refusé), null accepté', async () => {
    jour = '2027-02-15';
    const { adm } = await creerActeurs(ctx);
    const refus = (corps: object, l: string) =>
      refusParametres(ctx, 400, () => patcher(ctx, adm, corps), l);
    await refus({ bandeau_fin: '2027-02-30' }, 'jour inexistant');
    await refus({ bandeau_fin: '15/02/2027' }, 'format');
    await refus({ bandeau_fin: 20270215 }, 'type');
    await refus({ bandeau_fin: '' }, 'chaîne vide');
    expect((await patcher(ctx, adm, { bandeau_fin: '2027-03-01' })).json()).toMatchObject({
      bandeau_fin: '2027-03-01',
    });
    expect((await patcher(ctx, adm, { bandeau_fin: null })).json()).toMatchObject({
      bandeau_fin: null,
    });
  });

  it('BAN-3 : public : fin incluse (le jour de fin affiché, la veille non), sans fin toujours, sans texte null', async () => {
    jour = '2027-02-15';
    const { adm } = await creerActeurs(ctx);
    expect((await publique(ctx)).json().bandeau).toBeNull();
    await patcher(ctx, adm, { bandeau_fin: '2027-02-15' }); // sans texte : rien à afficher
    expect((await publique(ctx)).json().bandeau).toBeNull();
    await patcher(ctx, adm, { bandeau_texte: 'Maintenance' });
    expect((await publique(ctx)).json().bandeau).toEqual({
      texte: 'Maintenance',
      fin: '2027-02-15',
    });
    jour = '2027-02-16';
    expect((await publique(ctx)).json().bandeau).toBeNull();
    await patcher(ctx, adm, { bandeau_fin: null });
    expect((await publique(ctx)).json().bandeau).toEqual({ texte: 'Maintenance', fin: null });
  });

  it('BAN-4 : date passée acceptée ; GET administrateur rend le bandeau expiré, public null', async () => {
    jour = '2027-02-15';
    const { adm } = await creerActeurs(ctx);
    const r = await patcher(ctx, adm, { bandeau_texte: 'Ancien', bandeau_fin: '2027-02-01' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ bandeau_texte: 'Ancien', bandeau_fin: '2027-02-01' });
    expect((await lire(ctx, adm)).json()).toMatchObject({
      bandeau_texte: 'Ancien',
      bandeau_fin: '2027-02-01',
    });
    expect((await publique(ctx)).json().bandeau).toBeNull();
  });

  it('BAN-5 : l’expiration est évaluée à chaque requête sur la mémoire : aucune requête sur `parametres`', async () => {
    jour = '2027-02-15';
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { bandeau_texte: 'Maintenance', bandeau_fin: '2027-02-15' });
    await publique(ctx);
    let avant: unknown;
    let apres: unknown;
    const lectures = await lecturesParametres(async () => {
      avant = (await publique(ctx)).json().bandeau;
      jour = '2027-02-16';
      apres = (await publique(ctx)).json().bandeau;
    });
    expect(avant).toEqual({ texte: 'Maintenance', fin: '2027-02-15' });
    expect(apres).toBeNull();
    expect(lectures).toBe(0);
  });
});
