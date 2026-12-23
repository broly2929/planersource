// Lot sur-mesure-3 (D-510) : découpage par jalon et par maturité. SPM-16 à SPM-21 (docs/tests.md). Valeurs recopiées de
// SPEC §12.8 point 14 (cas SPM-K à SPM-O).
import { describe, expect, it } from 'vitest';
import { lireDefinition, maturiteDe, parametresDefinition } from '../src/charge/sur-mesure.js';
import { decouperJalons } from '../src/charge/jalons-sur-mesure.js';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, corps as corpsVue } from './lot1-helpers.js';
import { imputer } from './pilotage-helpers.js';
import {
  activite,
  assigner,
  compact,
  corps,
  creerProjetSql,
  INTERDIT,
  INVALIDE,
  J,
  lire,
  mondeSurMesure,
  NON_AUTH,
} from './sur-mesure-helpers.js';

const BOM = '\uFEFF';
const JALONS = '/api/pilotage/sur-mesure/jalons';

async function jalon(
  ctx: TestCtx,
  projetId: number,
  nom: string,
  rang: number,
  dates: { planifiee?: string; validee?: string },
): Promise<void> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO element (projet_id, type, rang, nom) VALUES ($1, 'jalon', $2, $3) RETURNING id`,
    [projetId, rang, nom],
  );
  await ctx.pool.query('INSERT INTO jalon (id, date_planifiee, date_validee) VALUES ($1, $2, $3)', [
    rows[0]!.id,
    dates.planifiee ?? null,
    dates.validee ?? null,
  ]);
}

async function mondeP3(ctx: TestCtx) {
  const m = await mondeSurMesure(ctx);
  const p3 = await creerProjetSql(ctx, 'P3', 'Projet trois', m.chef.id, { parent: m.p1 });
  const lot = await activite(ctx, p3, 'Lot', 1);
  await imputer(ctx, await assigner(ctx, p3, lot, m.alice.id), '2027-02-05', 4);
  return { ...m, p3 };
}

async function mondeJalons(ctx: TestCtx) {
  const m = await mondeP3(ctx);
  await jalon(ctx, m.p1, 'Beta', 10, { planifiee: '2027-03-15' });
  await jalon(ctx, m.p1, 'Alpha 1', 11, { planifiee: '2027-01-31' });
  await jalon(ctx, m.p1, 'Alpha 2', 12, { planifiee: '2027-02-10' });
  await jalon(ctx, m.p1, 'Revue', 13, { planifiee: '2027-01-20' });
  await jalon(ctx, m.p2, 'alpha 1', 10, { planifiee: '2026-12-31' });
  await jalon(ctx, m.p2, 'RC1', 11, { planifiee: '2027-05-31' });
  return m;
}

const P1 = 'P1 · Projet un';
const P2 = 'P2 · Projet deux';
const P3 = 'P3 · Projet trois';
const APRES = 'apres';
const SANS = 'sans';

describe('Découpage par jalon et par maturité (§12.8 point 14)', () => {
  const ctx = useTestApp(() => J);

  it('SPM-16 : maturité d’un nom de jalon', () => {
    for (const [nom, attendu] of [
      ['Alpha', 'Alpha'],
      ['Alpha 2', 'Alpha'],
      ['Alpha n°2', 'Alpha'],
      ['Alpha #3', 'Alpha'],
      ['Alpha (2)', 'Alpha'],
      ['Beta-3', 'Beta'],
      ['RC1', 'RC'],
      ['RC 1.2', 'RC'],
      ['v1.4 Beta', 'Beta'],
      ['V2 Release 1.0.3', 'Release'],
      ['Livraison 3 client', 'Livraison client'],
      ['Révision', 'Révision'],
      ['2027', '2027'],
      ['v1.0', 'v1.0'],
      ['Alpha 1/2', 'Alpha'],
      ['Livraison 12/03/2027', 'Livraison'],
      ['Alpha v.2', 'Alpha'],
      ['Alpha 2, client', 'Alpha client'],
      ['Alpha [2]', 'Alpha'],
      ['V1.4-Beta', 'Beta'],
      ['Alpha\u00002', 'Alpha'],
    ]) {
      expect(maturiteDe(nom!), nom).toBe(attendu);
    }
    // Nom démesuré : au plus 200 caractères, sans calcul long (@reviewer, déni de service).
    const debut = performance.now();
    expect(maturiteDe(`${'1'.repeat(200_000)}x`).length).toBeLessThanOrEqual(200);
    expect(performance.now() - debut).toBeLessThan(500);
  });

  it('SPM-17 : cas SPM-N et SPM-O', async () => {
    const m = await mondeP3(ctx);
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));
    expect(await voir('lignes=projet&valeur=impute&colonnes=jalon'), 'SPM-N').toEqual({
      colonnes: [SANS],
      lignes: [
        [P1, 8.5, 8.5],
        [P2, 1, 1],
        [P3, 4, 4],
      ],
      totaux: [13.5, 13.5],
    });
    await jalon(ctx, m.p1, 'Alpha', 10, { planifiee: '2027-02-28' });
    await jalon(ctx, m.p1, 'Alpha', 11, { planifiee: '2027-01-20' });
    expect(
      await voir(`lignes=projet&valeur=impute&colonnes=jalon&projet=${m.p1}`),
      'SPM-O',
    ).toEqual({
      colonnes: ['Alpha', 'Alpha (2)'],
      lignes: [
        [P1, 3, 5.5, 8.5],
        [P3, 0, 4, 4],
      ],
      totaux: [3, 9.5, 12.5],
    });
  });

  it('SPM-22 : cas SPM-K, SPM-L et SPM-M', async () => {
    const m = await mondeJalons(ctx);
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));
    expect(await voir('lignes=projet&valeur=impute&colonnes=jalon'), 'SPM-K').toEqual({
      colonnes: ['Alpha 1', 'Revue', 'Alpha 2'],
      lignes: [
        [P1, 0, 3, 5.5, 8.5],
        [P2, 1, 0, 0, 1],
        [P3, 0, 0, 4, 4],
      ],
      totaux: [1, 3, 9.5, 13.5],
    });
    expect(
      await voir('lignes=projet&valeur=impute&colonnes=maturite&maturite=alpha'),
      'SPM-L',
    ).toEqual({
      colonnes: ['Alpha'],
      lignes: [
        [P1, 8.5, 8.5],
        [P2, 1, 1],
        [P3, 4, 4],
      ],
      totaux: [13.5, 13.5],
    });
    expect(await voir('lignes=projet&valeur=restant&colonnes=maturite'), 'SPM-M').toEqual({
      colonnes: ['Beta', 'RC', APRES],
      lignes: [
        [P1, 6.5, 0, 7, 13.5],
        [P2, 0, 3, 0, 3],
      ],
      totaux: [6.5, 3, 7, 16.5],
    });
  });

  it('SPM-18 : date validée, sans date, même date, jalons propres', async () => {
    const m = await mondeP3(ctx);
    await jalon(ctx, m.p1, 'Sans date', 10, {});
    await jalon(ctx, m.p1, 'Second', 12, { planifiee: '2027-02-10' });
    await jalon(ctx, m.p1, 'Premier', 11, { validee: '2027-02-10' });
    await jalon(ctx, m.p1, 'Planifié', 13, { planifiee: '2027-03-31', validee: '2027-01-31' });
    await jalon(ctx, m.p3, 'Propre', 10, { planifiee: '2027-02-04' });
    const r = compact(
      corps(await lire(ctx, m.admin, 'lignes=projet&valeur=impute&colonnes=jalon')),
    );
    expect(r).toEqual({
      colonnes: ['Premier', APRES, SANS],
      lignes: [
        [P1, 8.5, 0, 0, 8.5],
        [P2, 0, 0, 1, 1],
        [P3, 0, 4, 0, 4],
      ],
      totaux: [8.5, 4, 1, 13.5],
    });
    const restant = compact(
      corps(await lire(ctx, m.admin, `lignes=projet&valeur=restant&colonnes=jalon&projet=${m.p1}`)),
    );
    expect(restant.colonnes).toEqual(['Planifié', APRES]);
    expect(restant.totaux).toEqual([6.5, 7, 13.5]);
  });

  it('SPM-19 : filtre `maturite`, adresse, refus, vue', async () => {
    const m = await mondeJalons(ctx);
    const base = 'lignes=projet&valeur=impute&colonnes=jalon';
    const d = lireDefinition({
      lignes: 'projet',
      valeur: 'impute',
      colonnes: 'jalon',
      maturite: ['Alpha', 'R&D, lot'],
    })!;
    expect(d.maturite).toEqual(['Alpha', 'R&D, lot']);
    expect(parametresDefinition(d)).toBe(`${base}&maturite=Alpha&maturite=R%26D%2C%20lot`);
    const deux = compact(corps(await lire(ctx, m.admin, `${base}&maturite=Revue&maturite=Beta`)));
    expect(deux).toEqual({
      colonnes: ['Revue', 'Beta', SANS],
      lignes: [
        [P1, 3, 5.5, 0, 8.5],
        [P2, 0, 0, 1, 1],
        [P3, 0, 4, 0, 4],
      ],
      totaux: [3, 9.5, 1, 13.5],
    });
    const mille = Array.from({ length: 21 }, (_, i) => `maturite=M${'x'.repeat(i)}`).join('&');
    for (const q of [
      'lignes=projet&valeur=impute&colonnes=mois&maturite=Alpha',
      `${base}&maturite=`,
      `${base}&maturite=Alpha&maturite=alpha`,
      `${base}&${mille}`,
      `${base}&maturite=${'x'.repeat(201)}`,
    ]) {
      const r = await lire(ctx, m.admin, q);
      expect(r.statusCode, q).toBe(400);
      expect(r.json()).toEqual(INVALIDE);
    }
    const vue = await appel(ctx, m.admin).post('/api/vues-sur-mesure', {
      nom: 'Jalons',
      definition: d,
    });
    expect(vue.statusCode, vue.body).toBe(201);
    expect(corpsVue(vue)).toMatchObject({ definition: d });
  });

  it('SPM-20 : liste des maturités', async () => {
    const m = await mondeJalons(ctx);
    const modele = await creerProjetSql(ctx, 'MOD', 'Modèle', m.chef.id, { modele: true });
    await jalon(ctx, modele, 'Gamma', 1, { planifiee: '2027-01-01' });
    await jalon(ctx, m.p1, 'Delta', 20, {});
    const liste = async (q = '') => {
      const r = await appel(ctx, m.controleur).get(`${JALONS}${q}`);
      expect(r.statusCode, r.body).toBe(200);
      return r.json() as unknown;
    };
    expect(await liste()).toEqual({ maturites: ['Alpha', 'Beta', 'RC', 'Revue'] });
    // P2 : « alpha 1 » ; P3 : les jalons de son parent P1.
    expect(await liste(`?projet=${m.p2}`)).toEqual({ maturites: ['alpha', 'RC'] });
    expect(await liste(`?projet=${m.p3}`)).toEqual({ maturites: ['Alpha', 'Beta', 'Revue'] });
    expect(await liste('?projet=999999')).toEqual({ maturites: [] });
    const refus = async (qui: Parameters<typeof appel>[1], q: string) => {
      const r = await appel(ctx, qui).get(`${JALONS}${q}`);
      return [r.statusCode, r.json() as unknown];
    };
    expect(await refus(undefined, '')).toEqual([401, NON_AUTH]);
    expect(await refus(m.alice, '?projet=x')).toEqual([403, INTERDIT]);
    expect(await refus(m.admin, '?projet=x')).toEqual([400, INVALIDE]);
  });

  it('SPM-23 : « Alpha », « Alpha » et « Alpha (2) » dans un projet : trois colonnes ; valeurs limites du filtre', async () => {
    const m = await mondeP3(ctx);
    await jalon(ctx, m.p1, 'Alpha', 10, { planifiee: '2027-01-11' });
    await jalon(ctx, m.p1, 'Alpha', 11, { planifiee: '2027-01-12' });
    await jalon(ctx, m.p1, 'Alpha (2)', 12, { planifiee: '2027-02-28' });
    const q = `lignes=projet&valeur=impute&colonnes=jalon&projet=${m.p1}`;
    const r = compact(corps(await lire(ctx, m.admin, q)));
    expect(r.colonnes).toEqual(['Alpha', 'Alpha (3)', 'Alpha (2)']);
    expect(r.lignes[0]).toEqual([P1, 2, 1, 5.5, 8.5]);
    const vingt = Array.from({ length: 19 }, (_, i) => `maturite=M${'x'.repeat(i)}`).join('&');
    const limite = `${q}&${vingt}&maturite=${'x'.repeat(200)}`;
    expect((await lire(ctx, m.admin, limite)).statusCode).toBe(200);
    expect((await lire(ctx, m.admin, `${q}&maturite=A%00B`)).statusCode).toBe(400);
    const vue = await appel(ctx, m.admin).post('/api/vues-sur-mesure', {
      nom: 'Refusée',
      definition: { lignes: ['projet'], valeur: 'impute', colonnes: 'mois', maturite: ['Alpha'] },
    });
    expect(vue.statusCode).toBe(400);
    expect((await ctx.pool.query('SELECT 1 FROM vue_sur_mesure')).rowCount).toBe(0);
  });

  it('SPM-27 : milliers de jalons de même nom : numérotés dans l’ordre, en temps proportionnel à leur nombre', () => {
    const n = 20_000;
    const jalons = Array.from({ length: n }, () => ({
      projet_id: 1,
      nom: 'Alpha',
      date: '2027-01-11',
    }));
    const debut = performance.now();
    const { colonnes } = decouperJalons(
      { parents: new Map([[1, null]]), jalons: new Map([[1, jalons]]) },
      'jalon',
      undefined,
    );
    // Avant correction : plus de 30 s (6 s pour 8 000 jalons).
    expect(performance.now() - debut).toBeLessThan(3000);
    expect([...colonnes.values()].map((c) => c.libelle).slice(0, 3)).toEqual([
      'Alpha',
      'Alpha (2)',
      'Alpha (3)',
    ]);
    expect([...colonnes.values()].at(-1)!.libelle).toBe(`Alpha (${n})`);
  });

  it('SPM-21 : export, colonnes traduites', async () => {
    const m = await mondeJalons(ctx);
    const url = '/api/pilotage/sur-mesure/export?lignes=equipe&valeur=restant&colonnes=jalon';
    const q = `${url}&maturite=beta`;
    const entete = async () => (await appel(ctx, m.admin).get(q)).body.split('\r\n')[0];
    expect(await entete()).toBe(`${BOM}Équipe;Beta;Après le dernier jalon;Sans jalon;Total`);
    await ctx.pool.query(`UPDATE utilisateur SET langue = 'en' WHERE id = $1`, [m.admin.id]);
    expect(await entete()).toBe(`${BOM}Team;Beta;After the last milestone;No milestone;Total`);
  });
});
