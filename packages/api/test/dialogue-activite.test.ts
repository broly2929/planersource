// Dialogue d'activité à onglets (D-323) : DAC-1 à DAC-4. `charge_reelle` et `reste_a_faire` de la vue d'une activité :
// sommes calculées à la lecture, sous la même visibilité que `charge_assignee`. Valeurs recopiées de SPEC §6
// « Dialogue d'activité à onglets (dialogue-activite, D-323) » point 10.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, corps, liste } from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerMonde, url } from './lot1-t2-helpers.js';
import { chefLecteur } from './lot6c-helpers.js';
import { JOUR, creerMondeDroits, leaderDe } from './droits-helpers.js';

describe('Dialogue d’activité : charge_reelle et reste_a_faire de la vue d’activité', () => {
  const ctx = useTestApp();

  it('DAC-1 : feuille avec deux assignations : charge assignée 3,5, réel 1,5, reste à faire 2', async () => {
    const m = await creerMonde(ctx);
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const alice = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 2.5 });
    const bob = await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 1 });
    await ctx.pool.query(
      'UPDATE assignation SET charge_reelle = 1, reste_a_faire = 1.5 WHERE id = $1',
      [alice.id],
    );
    await ctx.pool.query(
      'UPDATE assignation SET charge_reelle = 0.5, reste_a_faire = 0.5 WHERE id = $1',
      [bob.id],
    );
    const lignes = liste(await appel(ctx, m.admin).get(url.activites(m.projet.id)));
    expect(lignes.find((x) => x.id === f.id)).toMatchObject({
      charge_assignee: 3.5,
      charge_reelle: 1.5,
      reste_a_faire: 2,
    });
  });

  it('DAC-2 : parente = somme de ses feuilles descendantes (5,5 ; 1,5 ; 4) ; sans assignation : 0 ; 0 ; 0', async () => {
    const m = await creerMonde(ctx);
    const p = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'P' });
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F', parent_id: p.id });
    const g = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'G', parent_id: p.id });
    const vide = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'Vide' });
    const alice = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 2.5 });
    const bob = await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 1 });
    await creerAssignation(ctx, m.admin, g.id, m.alice.id, { charge_assignee: 2 });
    await ctx.pool.query(
      'UPDATE assignation SET charge_reelle = 1, reste_a_faire = 1.5 WHERE id = $1',
      [alice.id],
    );
    await ctx.pool.query(
      'UPDATE assignation SET charge_reelle = 0.5, reste_a_faire = 0.5 WHERE id = $1',
      [bob.id],
    );
    const lignes = liste(await appel(ctx, m.admin).get(url.activites(m.projet.id)));
    expect(lignes.find((x) => x.id === p.id)).toMatchObject({
      charge_assignee: 5.5,
      charge_reelle: 1.5,
      reste_a_faire: 4,
    });
    expect(lignes.find((x) => x.id === vide.id)).toMatchObject({
      charge_assignee: 0,
      charge_reelle: 0,
      reste_a_faire: 0,
    });
  });

  it('DAC-3 : chef en lecture seule : clés absentes (pas null) ; PATCH refusé, base inchangée', async () => {
    const m = await creerMonde(ctx);
    const a = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'Fixe' });
    await creerAssignation(ctx, m.admin, a.id, m.alice.id, { charge_assignee: 2 });
    const lecteur = await chefLecteur(ctx, m);
    const res = await appel(ctx, lecteur).get(url.activites(m.projet.id));
    expect(res.statusCode).toBe(200);
    for (const l of liste(res)) {
      expect('charge_reelle' in l, `activité ${String(l.id)}`).toBe(false);
      expect('reste_a_faire' in l, `activité ${String(l.id)}`).toBe(false);
    }
    const refus = await appel(ctx, lecteur).patch(url.activite(a.id), { nom: 'Pirate' });
    expect(refus.statusCode).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(refus.json())).not.toContain('charge_reelle');
    expect(JSON.stringify(refus.json())).not.toContain('reste_a_faire');
    const apres = liste(await appel(ctx, m.admin).get(url.activites(m.projet.id)));
    expect(apres.find((x) => x.id === a.id)).toMatchObject({ nom: 'Fixe' });
  });
});

describe('Dialogue d’activité : POST, PATCH et leader métier', () => {
  const ctx = useTestApp(() => JOUR);

  it('DAC-4-r1 : POST et PATCH par l’administrateur : clés présentes ; le leader métier les reçoit', async () => {
    const d = await creerMondeDroits(ctx);
    const creee = await appel(ctx, d.admin).post(url.activites(d.p.id), { nom: 'Nouvelle' });
    expect(creee.statusCode).toBe(201);
    expect(corps(creee)).toMatchObject({ charge_reelle: 0, reste_a_faire: 0 });
    const id = corps(creee).id as number;
    await creerAssignation(ctx, d.admin, id, d.alice.id, { charge_assignee: 2 });
    const modif = await appel(ctx, d.admin).patch(url.activite(id), { nom: 'Renommée' });
    expect(modif.statusCode).toBe(200);
    expect(corps(modif)).toMatchObject({ charge_reelle: 0, reste_a_faire: 2 });

    const vueLeader = liste(await appel(ctx, leaderDe(d)).get(url.activites(d.p.id)));
    const fp2 = vueLeader.find((x) => x.id === d.fp2.id)!;
    expect(fp2).toMatchObject({ charge_assignee: 3, reste_a_faire: 3 });
    expect('charge_reelle' in fp2).toBe(true);
  });
});
