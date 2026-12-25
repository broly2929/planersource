// Lot moteur-restes (D-521) : boucle de dépendances passant par une activité parente, dans un seul projet sans borne
// (SPEC §3 « Cycles ») : CYP-1 à CYP-3.
import { describe, expect, it } from 'vitest';
import { refusSansEffet, useTestApp } from './helpers.js';
import { appel, corps, creerActeur, creerProjet } from './lot1-helpers.js';
import { creerActivite, creerDependance, url } from './lot1-t2-helpers.js';

const REGLE = { erreur: 'Règle de planning non respectée' };
const TABLES = ['element', 'activite', 'dependance', 'historique'];

describe('Boucle par une activité parente (D-521)', () => {
  const ctx = useTestApp();

  /** Projet d'un chef : A, X (sous A si `sousA`) et Y. */
  async function monde(sousA: boolean) {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const p = await creerProjet(ctx, admin, { chef_id: chef.id });
    const A = await creerActivite(ctx, chef, p.id, { nom: 'A' });
    const X = await creerActivite(ctx, chef, p.id, {
      nom: 'X',
      ...(sousA ? { parent_id: A.id } : {}),
    });
    const Y = await creerActivite(ctx, chef, p.id, { nom: 'Y' });
    return { chef, p, A, X, Y };
  }

  it('CYP-1 : A → Y, puis Y → X, X sous A : lien refusé, base inchangée', async () => {
    const m = await monde(true);
    await creerDependance(ctx, m.chef, m.p.id, m.A.id, m.Y.id);
    await refusSansEffet(ctx, TABLES, 422, async () => {
      const res = await appel(ctx, m.chef).post(url.dependances(m.p.id), {
        predecesseur_id: m.Y.id,
        successeur_id: m.X.id,
        type: 'FD',
        delai: 0,
      });
      expect(corps(res)).toEqual(REGLE);
      return res;
    });
  });

  it('CYP-2 : A → Y → X, puis A déplacé sous X : refusé, base inchangée', async () => {
    const m = await monde(false);
    await creerDependance(ctx, m.chef, m.p.id, m.A.id, m.Y.id);
    await creerDependance(ctx, m.chef, m.p.id, m.Y.id, m.X.id);
    await refusSansEffet(ctx, TABLES, 422, async () => {
      const res = await appel(ctx, m.chef).post(url.deplacer(m.A.id), { parent_id: m.X.id });
      expect(corps(res)).toEqual(REGLE);
      return res;
    });
  });

  it('CYP-3 : sans boucle, le lien et le déplacement passent', async () => {
    const m = await monde(true);
    await creerDependance(ctx, m.chef, m.p.id, m.Y.id, m.X.id);
    const Z = await creerActivite(ctx, m.chef, m.p.id, { nom: 'Z' });
    await creerDependance(ctx, m.chef, m.p.id, m.A.id, Z.id);
    const res = await appel(ctx, m.chef).post(url.deplacer(m.X.id), { parent_id: null });
    expect(res.statusCode).toBe(200);
  });
});
