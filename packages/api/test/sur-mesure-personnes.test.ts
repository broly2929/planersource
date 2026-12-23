// Lot sur-mesure-4 (D-511) : nombre de personnes et graphiques. SPM-24 à SPM-26 (docs/tests.md). Valeurs recopiées de
// SPEC §12.8 point 15 (cas SPM-P, SPM-Q, SPM-R).
import { describe, expect, it } from 'vitest';
import { lireDefinition, parametresDefinition } from '../src/charge/sur-mesure.js';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, corps as corpsVue } from './lot1-helpers.js';
import { compact, corps, INVALIDE, J, lire, mondeSurMesure } from './sur-mesure-helpers.js';

const BOM = '\uFEFF';

async function monde(ctx: TestCtx) {
  const m = await mondeSurMesure(ctx);
  const poser = (id: number, ...v: (string | null)[]) =>
    ctx.pool.query(
      'INSERT INTO situation (utilisateur_id, debut, fin, statut) VALUES ($1, $2, $3, $4)',
      [id, ...v],
    );
  await poser(m.alice.id, '2026-01-01', '2027-01-31', 'interne');
  await poser(m.alice.id, '2027-02-01', null, 'externe');
  await poser(m.bob.id, '2026-01-01', null, 'externe');
  return m;
}

describe('Nombre de personnes et graphiques (§12.8 point 15)', () => {
  const ctx = useTestApp(() => J);

  it('SPM-24 : cas SPM-P, SPM-Q et SPM-R', async () => {
    const m = await monde(ctx);
    const voir = async (q: string) => compact(corps(await lire(ctx, m.leader, q)));
    expect(await voir('lignes=projet&valeur=personnes&colonnes=mois'), 'SPM-P').toEqual({
      colonnes: ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'],
      lignes: [
        ['P1 · Projet un', 0, 2, 2, 2, 2, 0, 3],
        ['P2 · Projet deux', 1, 0, 0, 0, 0, 1, 1],
      ],
      totaux: [1, 2, 2, 2, 2, 1, 3],
    });
    expect(await voir('lignes=equipe&valeur=personnes&colonnes=exercice'), 'SPM-Q').toEqual({
      colonnes: ['2026', '2027'],
      lignes: [
        ['Dev', 1, 1, 1],
        ['Ops', 1, 1, 1],
        [null, 1, 0, 1],
      ],
      totaux: [3, 2, 3],
    });
    expect(await voir('lignes=statut&valeur=personnes'), 'SPM-R').toEqual({
      colonnes: [],
      lignes: [
        ['interne', 1],
        ['externe', 2],
        [null, 1],
      ],
      totaux: [3],
    });
    const brut = await lire(ctx, m.admin, 'lignes=equipe&valeur=personnes&colonnes=mois');
    for (const x of ['Alice', 'Bob', 'Carol', 'personne', 'ressource_id']) {
      expect(brut.body, x).not.toContain(x);
    }
  });

  it('SPM-25 : graphique : adresse, vue, refus', async () => {
    const m = await monde(ctx);
    const q = 'lignes=projet&valeur=personnes&colonnes=mois';
    const d = lireDefinition({
      lignes: 'projet',
      valeur: 'personnes',
      colonnes: 'mois',
      graphique: 'aires',
    })!;
    expect(parametresDefinition(d)).toBe(`${q}&graphique=aires`);
    const sans = await lire(ctx, m.admin, q);
    for (const g of ['aires', 'histogramme']) {
      const r = await lire(ctx, m.admin, `${q}&graphique=${g}`);
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual(sans.json());
    }
    for (const refusee of [
      `${q}&graphique=camembert`,
      'lignes=projet&valeur=personnes&graphique=aires',
      'lignes=equipe&valeur=impute&colonnes=projet&graphique=histogramme',
    ]) {
      const r = await lire(ctx, m.admin, refusee);
      expect(r.statusCode, refusee).toBe(400);
      expect(r.json()).toEqual(INVALIDE);
    }
    const poser = (definition: object) =>
      appel(ctx, m.admin).post('/api/vues-sur-mesure', { nom: 'Équipes', definition });
    expect((await poser({ ...d, colonnes: 'projet' })).statusCode).toBe(400);
    expect((await ctx.pool.query('SELECT 1 FROM vue_sur_mesure')).rowCount).toBe(0);
    const vue = await poser(d);
    expect(vue.statusCode, vue.body).toBe(201);
    expect(corpsVue(vue)).toMatchObject({ definition: d });
  });

  it('SPM-26 : export', async () => {
    const m = await monde(ctx);
    const lignes = async (q: string) =>
      (await appel(ctx, m.admin).get(`/api/pilotage/sur-mesure/export?${q}`)).body
        .trimEnd()
        .split('\r\n');
    expect(await lignes('lignes=equipe&valeur=personnes&colonnes=exercice')).toEqual([
      `${BOM}Équipe;Exercice 2026-2027;Exercice 2027-2028;Total`,
      'Dev;1;1;1',
      'Ops;1;1;1',
      'Sans équipe;1;0;1',
      'Total;3;2;3',
    ]);
    expect((await lignes('lignes=equipe&valeur=personnes'))[0]).toBe(
      `${BOM}Équipe;Nombre de personnes`,
    );
    await ctx.pool.query(`UPDATE utilisateur SET langue = 'en' WHERE id = $1`, [m.admin.id]);
    expect((await lignes('lignes=equipe&valeur=personnes'))[0]).toBe(`${BOM}Team;Number of people`);
  });
});
