// Lot motifs-absence (D-531) : MAB-1 et MAB-2. Valeurs recopiées de SPEC §4, « Absences et charge depuis le taux »,
// point 7 bis : le motif n'est lu que par la personne concernée et par l'administrateur.
import { describe, expect, it } from 'vitest';
import { useTestApp, type Role, type TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';

interface Absence {
  id: number;
  ressource_id: number;
  debut: string;
  fin: string;
  portion: string;
  motif?: string;
}
const JOUR = '2027-01-04';
const LISTE = '/api/absences?du=2027-01-01&au=2027-01-31';

async function monde(ctx: TestCtx) {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet', true);
  const leader = await creerActeur(ctx, 'leader@example.test', LEADER, true);
  const controleur = await creerActeur(
    ctx,
    'ctg@example.test',
    'controleur_gestion' as unknown as Role,
    true,
  );
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin, { chef_id: chef.id });
  await affecter(ctx, p.id, alice.id);
  const poser = async (qui: Acteur, motif: string): Promise<Absence> => {
    const r = await appel(ctx, admin).post('/api/absences', {
      ressource_id: qui.id,
      debut: JOUR,
      fin: JOUR,
      portion: 'journee',
      motif,
    });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as Absence;
  };
  return { admin, chef, leader, controleur, alice, poser };
}

describe('Motif d’une absence : la personne et l’administrateur seulement (D-531)', () => {
  const ctx = useTestApp(() => JOUR);

  it('MAB-1 : lecture d’autrui sans motif pour le chef, le leader et le contrôleur ; la sienne avec ; administrateur et personne concernée avec', async () => {
    const m = await monde(ctx);
    const deAlice = await m.poser(m.alice, 'formation');
    for (const qui of [m.chef, m.leader, m.controleur]) await m.poser(qui, 'conge');
    const lire = async (qui: Acteur, url: string) => {
      const r = await appel(ctx, qui).get(url);
      expect(r.statusCode, r.body).toBe(200);
      return r.json() as Absence[];
    };
    const masquee: Partial<Absence> = { ...deAlice };
    delete masquee.motif;
    for (const qui of [m.chef, m.leader, m.controleur]) {
      const lues = await lire(qui, LISTE);
      expect(lues).toHaveLength(4);
      expect(lues.find((a) => a.ressource_id === m.alice.id)).toEqual(masquee);
      expect(lues.filter((a) => 'motif' in a).map((a) => a.ressource_id)).toEqual([qui.id]);
      expect(await lire(qui, `${LISTE}&ressource_id=${m.alice.id}`)).toEqual([masquee]);
    }
    expect((await lire(m.admin, LISTE)).every((a) => a.motif !== undefined)).toBe(true);
    expect(await lire(m.alice, LISTE)).toEqual([deAlice]);
  });

  it('MAB-2 : modification par le chef ou le leader : dates seules, réponse sans motif et motif gardé en base ; motif envoyé, renvoyé', async () => {
    const m = await monde(ctx);
    const a = await m.poser(m.alice, 'formation');
    const enBase = async () =>
      (
        await ctx.pool.query<{ motif: string; portion: string }>(
          'SELECT motif, portion FROM absence WHERE id = $1',
          [a.id],
        )
      ).rows[0];
    const url = `/api/absences/${a.id}`;
    for (const [qui, portion] of [
      [m.chef, 'matin'],
      [m.leader, 'apres_midi'],
    ] as const) {
      const r = await appel(ctx, qui).patch(url, { portion });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toMatchObject({ id: a.id, portion });
      expect(r.json()).not.toHaveProperty('motif');
      expect(await enBase()).toEqual({ motif: 'formation', portion });
    }
    const choisi = await appel(ctx, m.chef).patch(url, { motif: 'autre' });
    expect(choisi.json()).toMatchObject({ motif: 'autre' });
    expect(await enBase()).toEqual({ motif: 'autre', portion: 'apres_midi' });
    const admin = await appel(ctx, m.admin).patch(url, { portion: 'journee' });
    expect(admin.json()).toMatchObject({ motif: 'autre' });
    const alice = await appel(ctx, m.alice).patch(url, { portion: 'matin' });
    expect(alice.json()).toMatchObject({ motif: 'autre' });
  });
});
