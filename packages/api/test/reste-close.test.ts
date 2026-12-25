// Lot reste-close (D-532) : RCL-1 à RCL-3. Valeurs recopiées de SPEC §6, « Reste à faire par assignation », point 6,
// « Activité close ». Tout refus : empreinte de la base relue, inchangée (historique compris).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, corps } from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerMonde, url } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { JOUR } from './droits-helpers.js';

const CLOSE = { erreur: 'Activité close', code: 'activite_close' };

async function refusSansEffet(
  ctx: TestCtx,
  envoi: () => Promise<{ statusCode: number; body: string; json: () => unknown }>,
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoi();
  expect(res.statusCode, res.body).toBe(422);
  expect(res.json()).toEqual(CLOSE);
  expect(await empreinte(ctx)).toEqual(avant);
}

describe('Activité close : son reste à faire n’augmente pas (D-532)', () => {
  const ctx = useTestApp(() => JOUR);

  /** Activité F close, Alice assignée (charge 5, réel 2, reste 3). */
  async function depart() {
    const m = await creerMonde(ctx);
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const a = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 5 });
    await ctx.pool.query(
      'UPDATE assignation SET charge_reelle = 2, reste_a_faire = 3 WHERE id = $1',
      [a.id],
    );
    const close = async (valeur: boolean) => {
      const r = await appel(ctx, m.chef).patch(url.activite(f.id), { close: valeur });
      expect(r.statusCode, r.body).toBe(200);
    };
    await close(true);
    return { m, f, a, close };
  }

  it('RCL-1 : reste ou charge augmentés refusés, base inchangée ; gardés ou baissés permis ; rouverte, permis', async () => {
    const { m, a, close } = await depart();
    const patch = (c: Record<string, unknown>) =>
      appel(ctx, m.chef).patch(url.assignation(a.id), c);
    await refusSansEffet(ctx, () => patch({ reste_a_faire: 3.01 }));
    await refusSansEffet(ctx, () => patch({ charge_assignee: 6 }));
    for (const [c, attendu] of [
      [
        { reste_a_faire: 3, taux: 50 },
        { charge_assignee: 5, reste_a_faire: 3 },
      ],
      [{ charge_assignee: 4 }, { charge_assignee: 4, reste_a_faire: 2 }],
      [{ reste_a_faire: 0 }, { charge_assignee: 2, reste_a_faire: 0 }],
    ] as const) {
      const r = await patch(c);
      expect(r.statusCode, r.body).toBe(200);
      expect(corps(r)).toMatchObject(attendu);
    }
    await refusSansEffet(ctx, () => patch({ reste_a_faire: 1 }));
    await close(false);
    const r = await patch({ reste_a_faire: 1 });
    expect(r.statusCode, r.body).toBe(200);
    expect(corps(r)).toMatchObject({ charge_assignee: 3, reste_a_faire: 1 });
  });

  it('RCL-2 : nouvelle assignation, seule et par équipe : charge > 0 refusée, base inchangée ; charge 0 créée', async () => {
    const { m, f } = await depart();
    const seule = (charge: number) =>
      appel(ctx, m.chef).post(url.assignationsActivite(f.id), {
        ressource_id: m.bob.id,
        charge_assignee: charge,
      });
    await refusSansEffet(ctx, () => seule(1));
    const equipe = corps(
      await appel(ctx, m.admin).post('/api/equipes', { nom: 'Dév' }),
    ) as unknown as { id: number };
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = $2', [
      equipe.id,
      m.bob.id,
    ]);
    const lot = (charge: number) =>
      appel(ctx, m.chef).post(`${url.assignationsActivite(f.id)}/lot`, {
        equipe_id: equipe.id,
        charge_assignee: charge,
      });
    await refusSansEffet(ctx, () => lot(1));
    const r = await lot(0);
    expect(r.statusCode, r.body).toBe(201);
  });

  it('RCL-3 : charge commune augmentée ou ajoutée refusée, base inchangée ; baissée permise ; augmentée en rouvrant permise', async () => {
    const m = await creerMonde(ctx);
    const x = await creerActivite(ctx, m.admin, m.projet.id, {
      nom: 'X',
      mode: 'EQUIPE',
      charge_commune: 6,
    });
    const patch = (c: Record<string, unknown>) => appel(ctx, m.chef).patch(url.activite(x.id), c);
    const ok = async (c: Record<string, unknown>) => {
      const r = await patch(c);
      expect(r.statusCode, r.body).toBe(200);
    };
    await ok({ close: true });
    await refusSansEffet(ctx, () => patch({ charge_commune: 7 }));
    await ok({ charge_commune: 5 });
    await ok({ charge_commune: null });
    await refusSansEffet(ctx, () => patch({ charge_commune: 1 }));
    await ok({ charge_commune: 7, close: false });
  });
});
