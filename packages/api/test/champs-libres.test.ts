// Lot champs-libres (D-497) : champs libres d'une personne, SPEC §3 « Champs libres d'une personne ». CHL-1 à CHL-5.
import { describe, expect, it } from 'vitest';
import { useTestApp, type Role, type TestCtx } from './helpers.js';
import { appel, corps, creerActeur, liste, type Acteur, type Corps } from './lot1-helpers.js';
import { refus } from './taux-helpers.js';

const CHAMPS = '/api/champs-libres';
const unChamp = (id: number | string) => `${CHAMPS}/${id}`;
const valeurs = (id: number | string) => `/api/utilisateurs/${id}/champs-libres`;

const creer = async (ctx: TestCtx, admin: Acteur, nom: string): Promise<number> => {
  const r = await appel(ctx, admin).post(CHAMPS, { nom });
  expect(r.statusCode, r.body).toBe(201);
  expect(r.json()).toEqual({ id: (corps(r) as { id: number }).id, nom: nom.trim() });
  return (corps(r) as { id: number }).id;
};

const ecrire = (ctx: TestCtx, admin: Acteur, id: number, v: Corps[]) =>
  appel(ctx, admin).put(valeurs(id), { valeurs: v });

async function monde(ctx: TestCtx) {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource');
  return { admin, alice };
}

describe('champs libres d’une personne (SPEC §3, D-497, CHL-n)', () => {
  const ctx = useTestApp();

  it('CHL-1 : champs créés, triés, renommés, comptés, supprimés avec leurs valeurs ; historique', async () => {
    const { admin, alice } = await monde(ctx);
    const site = await creer(ctx, admin, '  Site ');
    const badge = await creer(ctx, admin, 'badge');
    expect(
      (await ecrire(ctx, admin, alice.id, [{ champ_id: site, valeur: 'Lyon' }])).statusCode,
    ).toBe(200);
    expect(liste(await appel(ctx, admin).get(CHAMPS))).toEqual([
      { id: badge, nom: 'badge', valeurs: 0 },
      { id: site, nom: 'Site', valeurs: 1 },
    ]);
    const p = await appel(ctx, admin).patch(unChamp(site), { nom: 'SITE' });
    expect([p.statusCode, p.json()]).toEqual([200, { id: site, nom: 'SITE' }]);
    expect((await appel(ctx, admin).delete(unChamp(site))).statusCode).toBe(204);
    expect(liste(await appel(ctx, admin).get(CHAMPS))).toEqual([
      { id: badge, nom: 'badge', valeurs: 0 },
    ]);
    const reste = await ctx.pool.query('SELECT 1 FROM valeur_champ_libre');
    expect(reste.rowCount).toBe(0);
    const { rows } = await ctx.pool.query(
      `SELECT operation FROM historique WHERE entite = 'champ_libre' ORDER BY id`,
    );
    expect(rows.map((r: { operation: string }) => r.operation)).toEqual([
      'creation',
      'creation',
      'modification',
      'suppression',
    ]);
  });

  it('CHL-2 : valeurs lues, écrites en partie, effacées ; aucune valeur dans l’historique', async () => {
    const { admin, alice } = await monde(ctx);
    const badge = await creer(ctx, admin, 'Badge');
    const site = await creer(ctx, admin, 'Site');
    const attendu = (b: string | null, s: string | null) => [
      { champ_id: badge, nom: 'Badge', valeur: b },
      { champ_id: site, nom: 'Site', valeur: s },
    ];
    expect((await appel(ctx, admin).get(valeurs(alice.id))).json()).toEqual(attendu(null, null));
    const pose = await ecrire(ctx, admin, alice.id, [
      { champ_id: badge, valeur: ' B-secret-42 ' },
      { champ_id: site, valeur: 'Lyon' },
    ]);
    expect([pose.statusCode, pose.json()]).toEqual([200, attendu('B-secret-42', 'Lyon')]);
    const partiel = await ecrire(ctx, admin, alice.id, [{ champ_id: site, valeur: 'Brest' }]);
    expect(partiel.json()).toEqual(attendu('B-secret-42', 'Brest'));
    const efface = await ecrire(ctx, admin, alice.id, [
      { champ_id: badge, valeur: null },
      { champ_id: site, valeur: '  ' },
    ]);
    expect(efface.json()).toEqual(attendu(null, null));
    expect((await appel(ctx, admin).get(valeurs(admin.id))).json()).toEqual(attendu(null, null));
    const { rows } = await ctx.pool.query<{ h: string }>('SELECT h::text AS h FROM historique h');
    expect(rows.filter((r) => /secret|Lyon|Brest/.test(r.h))).toEqual([]);
  });

  it('CHL-3 : refus 400, 422, 409 ; base inchangée', async () => {
    const { admin, alice } = await monde(ctx);
    const site = await creer(ctx, admin, 'Site');
    const badge = await creer(ctx, admin, 'Badge');
    await ecrire(ctx, admin, alice.id, [{ champ_id: site, valeur: 'Lyon' }]);
    const a = appel(ctx, admin);
    const INVALIDE = { erreur: 'Données invalides' };
    for (const c of [{}, { nom: ' ' }, { nom: 'x'.repeat(101) }, { nom: 'X', type: 'date' }]) {
      await refus(ctx, () => a.post(CHAMPS, c), 400, INVALIDE, JSON.stringify(c).slice(0, 40));
      await refus(ctx, () => a.patch(unChamp(site), c), 400, INVALIDE, 'PATCH');
    }
    const v = (...x: Corps[]) => ecrire(ctx, admin, alice.id, x);
    const un = { champ_id: site, valeur: 'Brest' };
    await refus(ctx, () => v({ ...un, valeur: 'x'.repeat(501) }), 400, INVALIDE, 'long');
    await refus(ctx, () => v({ ...un, autre: 1 }), 400, INVALIDE, 'clé');
    await refus(ctx, () => v(un, { ...un, valeur: 'Nice' }), 400, INVALIDE, 'deux fois');
    const inconnu = { champ_id: badge + 1000, valeur: 'X' };
    await refus(ctx, () => v(un, inconnu), 422, { erreur: 'Champ inconnu' }, 'inconnu');
    const DOUBLON = { erreur: 'Champ déjà existant' };
    await refus(ctx, () => a.post(CHAMPS, { nom: 'sITE' }), 409, DOUBLON, 'POST');
    await refus(ctx, () => a.patch(unChamp(badge), { nom: 'site' }), 409, DOUBLON, 'PATCH');
    for (let i = 3; i <= 30; i++) await creer(ctx, admin, `Champ ${i}`);
    const LIMITE = { erreur: 'Limite de 30 champs atteinte' };
    await refus(ctx, () => a.post(CHAMPS, { nom: 'De trop' }), 422, LIMITE, 'limite');
  });

  it('CHL-4 : administrateur seul, 404 ; base inchangée', async () => {
    const { admin, alice } = await monde(ctx);
    const site = await creer(ctx, admin, 'Site');
    const corpsValeurs = { valeurs: [{ champ_id: site, valeur: 'Lyon' }] };
    const autres = [alice];
    for (const role of ['chef_de_projet', 'leader_metier', 'controleur_gestion']) {
      autres.push(await creerActeur(ctx, `${role}@example.test`, role as Role));
    }
    const appels = (qui?: Acteur) => {
      const a = appel(ctx, qui);
      return [
        () => a.get(CHAMPS),
        () => a.post(CHAMPS, { nom: 'Autre' }),
        () => a.patch(unChamp(site), { nom: 'Autre' }),
        () => a.delete(unChamp(site)),
        () => a.get(valeurs(alice.id)),
        () => a.put(valeurs(alice.id), corpsValeurs),
      ];
    };
    for (const f of appels()) await refus(ctx, f, 401, undefined, 'sans session');
    for (const qui of autres) {
      for (const f of appels(qui)) await refus(ctx, f, 403, { erreur: 'Interdit' }, qui.email);
    }
    const a = appel(ctx, admin);
    const CHAMP = { erreur: 'Champ introuvable' };
    const USER = { erreur: 'Utilisateur introuvable' };
    await refus(ctx, () => a.patch(unChamp(999999), {}), 404, CHAMP, 'PATCH');
    await refus(ctx, () => a.delete(unChamp('99999999999')), 404, CHAMP, 'DELETE');
    await refus(ctx, () => a.get(valeurs(999999)), 404, USER, 'GET');
    await refus(ctx, () => a.put(valeurs('x'), corpsValeurs), 404, USER, 'PUT');
  });

  it('CHL-5 : personne supprimée, valeurs effacées, champ gardé', async () => {
    const { admin, alice } = await monde(ctx);
    const site = await creer(ctx, admin, 'Site');
    await ecrire(ctx, admin, alice.id, [{ champ_id: site, valeur: 'Lyon' }]);
    await ecrire(ctx, admin, admin.id, [{ champ_id: site, valeur: 'Brest' }]);
    expect((await appel(ctx, admin).delete(`/api/utilisateurs/${alice.id}`)).statusCode).toBe(204);
    const { rows } = await ctx.pool.query('SELECT utilisateur_id, valeur FROM valeur_champ_libre');
    expect(rows).toEqual([{ utilisateur_id: admin.id, valeur: 'Brest' }]);
    expect(liste(await appel(ctx, admin).get(CHAMPS))).toEqual([
      { id: site, nom: 'Site', valeurs: 1 },
    ]);
    const lu = await appel(ctx, admin).get(valeurs(alice.id));
    expect(lu.statusCode).toBe(404);
  });

  it('CHL-6 : caractère de contrôle refusé dans un nom ou une valeur ; base inchangée', async () => {
    const { admin, alice } = await monde(ctx);
    const site = await creer(ctx, admin, 'Site');
    const a = appel(ctx, admin);
    const INVALIDE = { erreur: 'Données invalides' };
    await refus(ctx, () => a.post(CHAMPS, { nom: 'A\u0000' }), 400, INVALIDE, 'POST');
    await refus(ctx, () => a.patch(unChamp(site), { nom: 'A\u0007b' }), 400, INVALIDE, 'PATCH');
    const v = [{ champ_id: site, valeur: 'Ly\u0000on' }];
    await refus(ctx, () => ecrire(ctx, admin, alice.id, v), 400, INVALIDE, 'PUT');
  });
});
