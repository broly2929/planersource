// Lot regroupement-equipe (D-415) : `GET /api/pilotage/export` avec `regroupement=equipe`, modèles de vue « Par équipe »
// et migration 040 (SPEC §12.7 point 42). RGX-1 à RGX-7 (docs/tests.md, section « Lot regroupement-equipe (D-415) »).
// Valeurs recopiées des cas RGC-1 à RGC-6 (point 42 l) ; date du jour du serveur J = 15/01/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { creerActeur, type Acteur } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { poserTaux } from './couts-helpers.js';
import { appel, LEADER, sansEffet } from './mesures-helpers.js';
import { assigner, equipe, imputer, nommer, planifier, projet } from './pilotage-helpers.js';
import { enregistrer, poserDernierCalcul } from './arretes-helpers.js';

const J = '2027-01-15';
const BOM = '﻿';
const fichier = (lignes: string[]) => `${BOM}${lignes.join('\r\n')}\r\n`;
const ENTETE =
  'Équipe;Ressource;Projet;Activité;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027;08/2027;09/2027;10/2027;11/2027;12/2027';

interface Monde {
  admin: Acteur;
  chefC: Acteur;
  leader: Acteur;
  ressource: Acteur;
  alpha: number;
  zeta: number;
}

/** Jeu de SPEC §12.7 point 42 l. */
async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await nommer(
    ctx,
    await creerActeur(ctx, 'admin@rge.test', 'administrateur'),
    'Admin',
  );
  const chefC = await nommer(ctx, await creerActeur(ctx, 'c@rge.test', 'chef_de_projet'), 'Chef C');
  const leader = await nommer(ctx, await creerActeur(ctx, 'l@rge.test', LEADER), 'Leader');
  const ressource = await nommer(ctx, await creerActeur(ctx, 'r@rge.test', 'ressource'), 'Roger');
  const gens: Record<string, Acteur> = {};
  for (const nom of ['Alice', 'Bob', 'Chloé', 'Dan']) {
    gens[nom] = await nommer(
      ctx,
      await creerActeur(ctx, `${nom.toLowerCase().replace('é', 'e')}@rge.test`, 'ressource', true),
      nom,
    );
  }
  const alpha = await equipe(ctx, 'alpha');
  const zeta = await equipe(ctx, 'Zeta');
  await equipe(ctx, 'Vide');
  for (const [nom, eq] of [
    ['Alice', alpha],
    ['Bob', alpha],
    ['Chloé', zeta],
  ] as [string, number][]) {
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = $2 WHERE id = $1', [
      gens[nom]!.id,
      eq,
    ]);
  }
  for (const [nom, taux] of [
    ['Alice', 500],
    ['Bob', 400],
    ['Chloé', 600],
    ['Dan', 300],
  ] as [string, number][]) {
    await poserTaux(ctx, gens[nom]!.id, [['2027-01-01', null, taux]]);
  }
  const p1 = await projet(ctx, admin, 'P1', chefC, { nom: 'Projet un' });
  const p2 = await projet(ctx, admin, 'P2', admin, { nom: 'Projet deux' });
  const p3 = await projet(ctx, admin, 'P3', admin, { nom: 'Projet trois' });
  const analyse = await assigner(ctx, admin, p1.id, gens.Alice!, 'Analyse');
  await imputer(ctx, analyse, '2027-01-11', 2);
  await planifier(ctx, analyse, '2027-01-20', 3);
  const dev = await assigner(ctx, admin, p1.id, gens.Bob!, 'Développement');
  await planifier(ctx, dev, '2027-01-21', 4);
  const support = await assigner(ctx, admin, p2.id, gens.Alice!, 'Support');
  await planifier(ctx, support, '2027-01-22', 3);
  const recette = await assigner(ctx, admin, p2.id, gens.Dan!, 'Recette');
  await planifier(ctx, recette, '2027-01-25', 2);
  const etude = await assigner(ctx, admin, p3.id, gens.Chloé!, 'Étude');
  await planifier(ctx, etude, '2027-01-26', 10);
  await planifier(ctx, etude, '2027-02-10', 2);
  return { admin, chefC, leader, ressource, alpha, zeta };
}

describe('Export du tableau « Par équipe » (SPEC §12.7 point 42 k)', () => {
  const ctx = useTestApp(() => J);
  const get = (qui: Acteur | undefined, requete: string) =>
    appel(ctx, qui).get(`/api/pilotage/export?debut=2027-01${requete}`);

  it('RGX-1 : Charge, administrateur : fichier de RGC-5 ; base inchangée', async () => {
    const m = await monde(ctx);
    const r = await sansEffet(ctx, 200, () =>
      get(m.admin, '&affichage=charge&regroupement=equipe'),
    );
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toBe('attachment; filename="pilotage-2027-01.csv"');
    expect(r.body).toBe(
      fichier([
        ENTETE,
        'alpha;;;;12;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Disponible;;;42;40;46;44;42;44;44;44;44;42;44;46',
        'alpha;Écart;;;30;40;46;44;42;44;44;44;44;42;44;46',
        'alpha;Alice;;;8;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Alice;Écart;;13;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Alice;P1 · Projet un;;5;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;1 Analyse;5;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P2 · Projet deux;;3;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P2 · Projet deux;1 Support;3;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;;;4;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Bob;Écart;;17;20;23;22;21;22;22;22;22;21;22;23',
        'alpha;Bob;P1 · Projet un;;4;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;2 Développement;4;0;0;0;0;0;0;0;0;0;0;0',
        'Zeta;;;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Disponible;;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Écart;;;11;18;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Chloé;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;Écart;;11;18;23;22;21;22;22;22;22;21;22;23',
        'Zeta;Chloé;P3 · Projet trois;;10;2;0;0;0;0;0;0;0;0;0;0',
        'Zeta;Chloé;P3 · Projet trois;1 Étude;10;2;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;;;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Disponible;;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Écart;;;19;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Dan;Disponible;;21;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;Écart;;19;20;23;22;21;22;22;22;22;21;22;23',
        'Sans équipe;Dan;P2 · Projet deux;;2;0;0;0;0;0;0;0;0;0;0;0',
        'Sans équipe;Dan;P2 · Projet deux;2 Recette;2;0;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
  });

  it('RGX-2 : Coût : administrateur (RGC-2), Chef C (RGC-6) ; lignes de ressource de Chef C égales à « Par ressource »', async () => {
    const m = await monde(ctx);
    const adm = (await get(m.admin, '&affichage=cout&regroupement=equipe')).body.split('\r\n');
    expect(adm.filter((l) => /^[^;]+;;;;/.test(l))).toEqual([
      'alpha;;;;5600;0;0;0;0;0;0;0;0;0;0;0',
      'Zeta;;;;6000;1200;0;0;0;0;0;0;0;0;0;0',
      'Sans équipe;;;;600;0;0;0;0;0;0;0;0;0;0;0',
    ]);
    const chef = await sansEffet(ctx, 200, () =>
      get(m.chefC, '&affichage=cout&regroupement=equipe'),
    );
    expect(chef.body).toBe(
      fichier([
        ENTETE,
        'alpha;;;;4100;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;;;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Alice;P1 · Projet un;1 Analyse;2500;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;;;1600;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;;1600;0;0;0;0;0;0;0;0;0;0;0',
        'alpha;Bob;P1 · Projet un;2 Développement;1600;0;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
    expect(chef.body).not.toMatch(/Projet deux|Projet trois|Chloé|Dan/);
    // Aucun montant de plus que « Par ressource » : lignes de ressource identiques, ligne d'équipe = leur somme.
    const parRessource = (await get(m.chefC, '&affichage=cout&regroupement=ressource')).body
      .replace(BOM, '')
      .split('\r\n')
      .filter((l) => l !== '')
      .slice(1);
    const sousEquipe = chef.body
      .replace(BOM, '')
      .split('\r\n')
      .filter((l) => l !== '')
      .slice(1)
      .filter((l) => !/^[^;]+;;/.test(l))
      .map((l) => l.slice(l.indexOf(';') + 1));
    expect(sousEquipe).toEqual(parRessource);
  });

  it('RGX-3 : refus : `arrete` → 400 ; leader avec `arrete` → 403 ; rôle ressource → 403 ; sans session → 401 ; base inchangée', async () => {
    const m = await monde(ctx);
    await poserDernierCalcul(ctx);
    const a = await enregistrer(ctx, m.admin, 'Janvier', J);
    const r = await sansEffet(ctx, 400, () =>
      get(m.admin, `&affichage=charge&regroupement=equipe&arrete=${a.id}`),
    );
    expect(r.json()).toEqual({ erreur: 'Données invalides' });
    expect(r.headers['content-disposition']).toBeUndefined();
    const c = await sansEffet(ctx, 400, () =>
      get(m.admin, `&affichage=cout&regroupement=equipe&arrete=${a.id}`),
    );
    expect(c.json()).toEqual({ erreur: 'Données invalides' });
    // 400 avant 404 : arrêté inconnu.
    await sansEffet(ctx, 400, () =>
      get(m.admin, '&affichage=charge&regroupement=equipe&arrete=999999'),
    );
    const l = await sansEffet(ctx, 403, () =>
      get(m.leader, `&affichage=charge&regroupement=equipe&arrete=${a.id}`),
    );
    expect(l.json()).toEqual({ erreur: 'Interdit' });
    await sansEffet(ctx, 403, () => get(m.ressource, '&affichage=charge&regroupement=equipe'));
    await sansEffet(ctx, 401, () => get(undefined, '&affichage=charge&regroupement=equipe'));
    // Le même arrêté en « Par ressource » reste servi (contrôle du jeu).
    await sansEffet(ctx, 200, () =>
      get(m.admin, `&affichage=charge&regroupement=ressource&arrete=${a.id}`),
    );
  });

  it('RGX-4 : filtre « Équipe » : alpha seule ; « aucune » : « Sans équipe » seul', async () => {
    const m = await monde(ctx);
    const lignes = async (equipeParam: string) =>
      (await get(m.admin, `&equipe=${equipeParam}&affichage=charge&regroupement=equipe`)).body
        .replace(BOM, '')
        .split('\r\n')
        .filter((l) => l !== '')
        .slice(1);
    const a = await lignes(String(m.alpha));
    expect(a.length).toBe(15);
    expect(a.every((l) => l.startsWith('alpha;'))).toBe(true);
    const s = await lignes('aucune');
    expect(s.length).toBe(8);
    expect(s.every((l) => l.startsWith('Sans équipe;'))).toBe(true);
  });

  it('RGX-5 : Réalisé / Reste : deux colonnes par mois, alpha 2 et 10 en 01/2027, aucune ligne Disponible ni Écart', async () => {
    const m = await monde(ctx);
    const r = await sansEffet(ctx, 200, () =>
      get(m.admin, '&affichage=realise-reste&regroupement=equipe'),
    );
    const lignes = r.body.replace(BOM, '').split('\r\n');
    expect(
      lignes[0]!.startsWith(
        'Équipe;Ressource;Projet;Activité;01/2027 Réalisé;01/2027 Reste;02/2027 Réalisé',
      ),
    ).toBe(true);
    expect(lignes[1]).toBe(`alpha;;;;2;10;${Array.from({ length: 22 }, () => '0').join(';')}`);
    expect(r.body).not.toMatch(/;Disponible;|;Écart;/);
  });
});

describe('Modèles de vue « Par équipe » et migration 040 (SPEC §12.7 point 42 i)', () => {
  const ctx = useTestApp(() => J);

  it('RGX-6 : POST et PATCH avec `regroupement: equipe` acceptés, relus, en base', async () => {
    const admin = await creerActeur(ctx, 'mv@rge.test', 'administrateur');
    const a = appel(ctx, admin);
    const r = await a.post('/api/modeles-vue', {
      nom: 'Équipes',
      affichage: 'charge',
      regroupement: 'equipe',
      colonnes: ['ressource.disponible'],
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().regroupement).toBe('equipe');
    const autre = await a.post('/api/modeles-vue', {
      nom: 'Autre',
      affichage: 'cout',
      regroupement: 'ressource',
      colonnes: [],
    });
    expect(autre.statusCode).toBe(201);
    const p = await a.patch(`/api/modeles-vue/${autre.json().id}`, {
      affichage: 'cout',
      regroupement: 'equipe',
      colonnes: [],
    });
    expect(p.statusCode, p.body).toBe(200);
    expect(p.json().regroupement).toBe('equipe');
    const liste = (await a.get('/api/modeles-vue')).json() as { regroupement: string }[];
    expect(liste.map((x) => x.regroupement)).toEqual(['equipe', 'equipe']);
    const { rows } = await ctx.pool.query<{ regroupement: string }>(
      'SELECT regroupement FROM modele_vue ORDER BY id',
    );
    expect(rows.map((x) => x.regroupement)).toEqual(['equipe', 'equipe']);
  });

  it('RGX-7 : contrainte de `modele_vue.regroupement` : `equipe` accepté, `autre` refusé, base inchangée', async () => {
    const admin = await creerActeur(ctx, 'mg@rge.test', 'administrateur');
    const inserer = (regroupement: string, nom: string) =>
      ctx.pool.query(
        `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
         VALUES ($1, $2, 'charge', $3, '{}')`,
        [admin.id, nom, regroupement],
      );
    await inserer('equipe', 'E');
    const avant = await empreinte(ctx);
    await expect(inserer('autre', 'X')).rejects.toThrow(/modele_vue_regroupement_check/);
    expect(await empreinte(ctx)).toEqual(avant);
  });
});
