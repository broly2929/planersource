// Lot sur-mesure-2 (D-509) : interne ou externe, poste et site d'origine en ligne. SPM-12 à SPM-14 (docs/tests.md).
// Valeurs recopiées de SPEC §12.8 point 13 (cas SPM-H, SPM-I, SPM-J).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel } from './lot1-helpers.js';
import {
  compact,
  corps,
  J,
  lire,
  mondeSurMesure,
  type MondeSurMesure,
} from './sur-mesure-helpers.js';

const BOM = '\uFEFF';

async function mondeSituations(ctx: TestCtx): Promise<MondeSurMesure> {
  const m = await mondeSurMesure(ctx);
  const poser = (id: number, ...v: (string | null)[]) =>
    ctx.pool.query(
      'INSERT INTO situation (utilisateur_id, debut, fin, statut, poste, site) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, ...v],
    );
  await poser(m.alice.id, '2026-01-01', '2027-01-31', 'interne', 'Développeur', 'Lyon');
  await poser(m.alice.id, '2027-02-01', null, 'externe', 'développeur', 'Nantes');
  await poser(m.bob.id, '2026-01-01', null, 'externe', 'Testeur', null);
  return m;
}

describe('Pilotage sur mesure, situation des personnes (§12.8 point 13)', () => {
  const ctx = useTestApp(() => J);

  it('SPM-12 : cas SPM-H, SPM-I et SPM-J', async () => {
    const m = await mondeSituations(ctx);
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));
    expect(await voir('lignes=equipe,statut&valeur=impute&colonnes=projet'), 'SPM-H').toEqual({
      colonnes: ['P1 · Projet un', 'P2 · Projet deux'],
      lignes: [
        ['Dev', 'interne', 2, 1, 3],
        ['Dev', 'externe', 3, 0, 3],
        ['Ops', 'externe', 1, 0, 1],
        [null, null, 2.5, 0, 2.5],
      ],
      totaux: [8.5, 1, 9.5],
    });
    expect(await voir('lignes=site,otp,activite&valeur=restant&colonnes=mois'), 'SPM-I').toEqual({
      colonnes: ['2027-02', '2027-03', '2027-04', '2027-05'],
      lignes: [
        ['Nantes', 'OTP-A', 'P1 · 1 Développement', 1, 4, 2, 0, 7],
        ['Nantes', null, 'P2 · 1 Étude', 0, 0, 0, 3, 3],
        [null, 'OTP-A', 'P1 · 1 Développement', 0, 0, 5, 0, 5],
        [null, 'OTP-A', 'P1 · 2 Recette', 0, 1.5, 0, 0, 1.5],
      ],
      totaux: [1, 5.5, 7, 3, 16.5],
    });
    expect(await voir('lignes=poste&valeur=impute'), 'SPM-J').toEqual({
      colonnes: [],
      lignes: [
        ['Développeur', 6],
        ['Testeur', 1],
        [null, 2.5],
      ],
      totaux: [9.5],
    });
    const brut = (await lire(ctx, m.admin, 'lignes=site,poste,statut&valeur=impute')).body;
    for (const nom of ['Alice', 'Bob', 'Carol']) expect(brut).not.toContain(nom);
  });

  // D-530 (4), SEC-173 : interne ou externe et poste d'une personne supprimée gardés, pour les tableaux du passé.
  it('SIT-12 : personne supprimée : ses périodes sont gardées, les tableaux par poste et par statut sont inchangés', async () => {
    const m = await mondeSituations(ctx);
    const requete = 'lignes=statut,poste,site&valeur=impute';
    const periodes = async () =>
      (
        await ctx.pool.query('SELECT * FROM situation WHERE utilisateur_id = $1 ORDER BY id', [
          m.alice.id,
        ])
      ).rows;
    const [avant, lignes] = [corps(await lire(ctx, m.admin, requete)), await periodes()];
    expect(lignes).toHaveLength(2);
    // une personne à qui il reste à faire ne se supprime pas (D-326)
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = 0 WHERE ressource_id = $1', [
      m.alice.id,
    ]);
    const r = await appel(ctx, m.admin).delete(`/api/utilisateurs/${m.alice.id}`);
    expect(r.statusCode, r.body).toBe(204);
    expect(await periodes()).toEqual(lignes);
    expect(compact(corps(await lire(ctx, m.admin, requete)))).toEqual(compact(avant));
  });

  it('SPM-13 : mêmes totaux pour les quatre rôles de Pilotage, contrôleur de gestion compris ; périodes refusées', async () => {
    const m = await mondeSituations(ctx);
    for (const chemin of ['', '/export']) {
      for (const d of ['statut', 'poste', 'site', 'poste,site']) {
        const url = `/api/pilotage/sur-mesure${chemin}?lignes=projet,${d}&valeur=impute`;
        const attendu = (await appel(ctx, m.admin).get(url)).body;
        for (const qui of [m.autreChef, m.leader, m.controleur]) {
          const r = await appel(ctx, qui).get(url);
          expect(r.statusCode, `${qui.email} ${chemin} ${d}`).toBe(200);
          expect(r.body).toBe(attendu);
        }
        for (const nom of ['Alice', 'Bob', 'Carol']) expect(attendu).not.toContain(nom);
      }
    }
    // Les périodes elles-mêmes restent à l'administrateur.
    const periodes = await appel(ctx, m.controleur).get(
      `/api/utilisateurs/${m.alice.id}/situations`,
    );
    expect(periodes.statusCode).toBe(403);
  });

  it('SPM-14 : export, titres et valeurs traduits', async () => {
    const m = await mondeSituations(ctx);
    const url = '/api/pilotage/sur-mesure/export?lignes=statut,poste,site&valeur=impute';
    const lignes = async () => (await appel(ctx, m.admin).get(url)).body.trimEnd().split('\r\n');
    expect(await lignes()).toEqual([
      `${BOM}Interne ou externe;Poste;Site d’origine;Charge imputée à date (j)`,
      'Interne;Développeur;Lyon;3',
      'Externe;Développeur;Nantes;3',
      'Externe;Testeur;Non précisé;1',
      'Non précisé;Non précisé;Non précisé;2,5',
      'Total;;;9,5',
    ]);
    await ctx.pool.query(`UPDATE utilisateur SET langue = 'en' WHERE id = $1`, [m.admin.id]);
    const en = await lignes();
    expect(en[0]).toBe(
      `${BOM}Internal or external;Position;Site of origin;Work logged to date (d)`,
    );
    expect(en[1]).toBe('Internal;Développeur;Lyon;3');
    expect(en[4]).toBe('Not specified;Not specified;Not specified;2,5');
  });

  it('SPM-15 : partage au jour près, écriture propre au poste et au site, tri sans casse, trop de colonnes', async () => {
    const m = await mondeSurMesure(ctx);
    const poser = (id: number, ...v: (string | null)[]) =>
      ctx.pool.query(
        'INSERT INTO situation (utilisateur_id, debut, fin, poste, site) VALUES ($1, $2, $3, $4, $5)',
        [id, ...v],
      );
    // Noyau, Alice : imputé 3 le 10/02 ; planifié 4 le 10/03 : bornes comprises, changement en cours de mois.
    await poser(m.alice.id, '2027-02-01', '2027-02-10', 'SUPPORT', 'Support');
    await poser(m.alice.id, '2027-02-11', '2027-03-09', 'SUPPORT', 'atelier');
    await poser(m.alice.id, '2027-03-10', '2027-03-10', null, 'Bureau');
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));
    expect(
      await voir('lignes=site&valeur=impute&debut=2027-02&fin=2027-02&equipe=' + m.dev),
    ).toEqual({ colonnes: [], lignes: [['Support', 3]], totaux: [3] });
    // Restant : 1 le 20/02 (atelier), 4 le 10/03 (Bureau), 2 le 12/04 et 3 le 03/05 (sans période).
    expect(await voir(`lignes=site&valeur=restant&equipe=${m.dev}`)).toEqual({
      colonnes: [],
      lignes: [
        ['atelier', 1],
        ['Bureau', 4],
        [null, 5],
      ],
      totaux: [10],
    });
    expect((await voir(`lignes=projet&valeur=restant&equipe=${m.dev}`)).totaux).toEqual([10]);
    // Plus de 60 mois : 422, contrôleur de gestion compris.
    await ctx.pool.query(
      `UPDATE travail_planifie SET jour = '2040-05-03' WHERE jour = '2027-05-03'`,
    );
    const large = 'lignes=site&valeur=restant&colonnes=mois';
    expect((await lire(ctx, m.admin, large)).statusCode).toBe(422);
    expect((await lire(ctx, m.controleur, large)).statusCode).toBe(422);
  });
});
