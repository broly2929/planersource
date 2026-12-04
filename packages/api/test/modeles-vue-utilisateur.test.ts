// Lot vues-1 (D-354) : suppression d'un utilisateur et modèles de vue, MDV-22 et MDV-23.
// Valeurs : SPEC §2 « Suppression d'un utilisateur » point 1 et §12.7 point 24 ; refus de D-326.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, creerActeur, creerProjet } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { comptes, creer, type Modele } from './modeles-vue-helpers.js';

describe('Lot vues-1 : suppression d’un utilisateur et modèles de vue (D-354)', () => {
  const ctx = useTestApp();

  it('MDV-22 : les modèles de l’utilisateur supprimé disparaissent, ceux des autres restent, une seule entrée d’historique', async () => {
    const { admin, chef, leader } = await comptes(ctx);
    await creer(ctx, chef, 'Chef 1');
    await creer(ctx, chef, 'Chef 2', { affichage: 'cout' });
    await creer(ctx, admin, 'Admin 1');
    const l = await creer(ctx, leader, 'Leader 1');
    const avant = (await empreinte(ctx)).historique!;

    const r = await appel(ctx, admin).delete(`/api/utilisateurs/${chef.id}`);
    expect(r.statusCode, r.body).toBe(204);

    const chez = await ctx.pool.query<{ compte: number }>(
      'SELECT compte FROM modele_vue ORDER BY compte',
    );
    expect(chez.rows.map((x) => x.compte)).toEqual([admin.id, leader.id]);
    expect(
      ((await appel(ctx, admin).get('/api/modeles-vue')).json() as Modele[]).map((m) => m.nom),
    ).toEqual(['Admin 1']);
    expect((await appel(ctx, leader).get('/api/modeles-vue')).json()).toEqual([l]);

    const apres = (await empreinte(ctx)).historique!;
    expect(apres).toHaveLength(avant.length + 1);
    const nouvelles = await ctx.pool.query<{
      entite: string;
      entite_id: number;
      operation: string;
    }>('SELECT entite, entite_id, operation FROM historique ORDER BY id DESC LIMIT 1');
    expect(nouvelles.rows[0]).toEqual({
      entite: 'utilisateur',
      entite_id: chef.id,
      operation: 'suppression',
    });
    const modeleHistorique = await ctx.pool.query(
      `SELECT 1 FROM historique WHERE entite::text ILIKE '%modele%'`,
    );
    expect(modeleHistorique.rows).toHaveLength(0);
  });

  it('MDV-23 : suppression refusée (inconnu, soi-même, utilisateur bloqué) : modèles intacts, base inchangée', async () => {
    const { admin, chef } = await comptes(ctx);
    await creer(ctx, admin, 'Admin 1');
    await creer(ctx, chef, 'Chef 1');
    const ordinaire = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
    await creer(ctx, ordinaire, 'Autre');

    await creerProjet(ctx, admin, { chef_id: ordinaire.id });
    const avant = await empreinte(ctx);
    const inconnu = await appel(ctx, admin).delete('/api/utilisateurs/999999');
    expect(inconnu.statusCode).toBe(404);
    const soi = await appel(ctx, admin).delete(`/api/utilisateurs/${admin.id}`);
    expect(soi.statusCode).toBe(422);
    expect(soi.json()).toMatchObject({ code: 'soi_meme' });
    const bloque = await appel(ctx, admin).delete(`/api/utilisateurs/${ordinaire.id}`);
    expect(bloque.statusCode, bloque.body).toBe(422);
    expect(bloque.json()).toMatchObject({ code: 'utilisateur_bloque' });
    expect(await empreinte(ctx)).toEqual(avant);
    expect(avant.modele_vue).toHaveLength(3);
  });
});
