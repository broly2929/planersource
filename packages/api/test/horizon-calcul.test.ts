import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { corps } from './lot1-helpers.js';
import { calculer, creerMonde, tache, travail } from './lot2a-helpers.js';

const D0 = '2027-01-04';

describe('horizon-calcul : horizon du calcul D0 + 10 ans (SPEC §5.9, D-440)', () => {
  const ctx = useTestApp();

  it('HOR-1 : 900 j en ASAP pour Alice, D0 04/01/2027 : tout est posé au-delà du 04/01/2030, aucun reste_non_pose, horizon 2037-01-04', async () => {
    const m = await creerMonde(ctx);
    const { assignation } = await tache(ctx, m.admin, m.projet.id, m.alice.id, 900);
    const res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    const r = corps(res) as { horizon: string; avertissements: unknown[] };
    expect(r.horizon).toBe('2037-01-04');
    expect(r.avertissements).toEqual([]);
    const lignes = await travail(ctx, assignation.id);
    const total = lignes.reduce((t, l) => t + Number(l.charge), 0);
    expect(total).toBe(900);
    expect((lignes.at(-1)?.jour ?? '') > '2030-01-04').toBe(true);
  });
});
