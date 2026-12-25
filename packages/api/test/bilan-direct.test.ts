// Lot bilan-direct (D-522) : `GET /api/arretes/:id/comparaison` et son export (SPEC §12.7 points 52 à 57), CBD-1 à
// CBD-7. Valeurs recopiées du point 57.
import { describe, expect, it } from 'vitest';
import type { LectureComparaison, MesuresComparees } from '../src/charge/comparaison.js';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import { activite, J_DIRECT, planifier } from './mesures-helpers.js';
import {
  appel,
  enregistrer,
  fichier,
  J_FEVRIER,
  mondeArretes,
  sansEffet,
  type MondeMesures,
} from './arretes-helpers.js';

const horloge = { jour: J_FEVRIER };

const m = (jours: number[], couts: number[], manquant = false): MesuresComparees => ({
  realise: jours[0]!,
  reste: jours[1]!,
  terminaison: jours[2]!,
  realise_cout: couts[0]!,
  reste_cout: couts[1]!,
  terminaison_cout: couts[2]!,
  taux_manquant: manquant,
});

describe('Bilan comparé à la situation en direct (SPEC §12.7 points 52 à 57)', () => {
  const ctx = useTestApp(() => horloge.jour);

  /** Monde de ARC-1, bilan de Adm au 15/02, puis horloge au 20/02. */
  async function monde(): Promise<MondeMesures & { bilan: number }> {
    horloge.jour = J_FEVRIER;
    const w = await mondeArretes(ctx);
    const { id } = await enregistrer(ctx, w.adm);
    horloge.jour = J_DIRECT;
    return { ...w, bilan: id };
  }
  const lire = async (qui: Acteur, id: number): Promise<LectureComparaison> => {
    const r = await appel(ctx, qui).get(`/api/arretes/${id}/comparaison`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as LectureComparaison;
  };
  const paire = (c: LectureComparaison, element: number, ressource: number) =>
    c.lignes.find((l) => l.element_id === element && l.ressource_id === ressource);

  it('CBD-1 : le jour du bilan, aucun écart', async () => {
    const w = await monde();
    horloge.jour = J_FEVRIER;
    const c = await lire(w.adm, w.bilan);
    expect(c.lignes).toHaveLength(3);
    for (const l of c.lignes) expect(l.direct).toEqual(l.bilan);
  });

  it('CBD-2 : au 20/02, réalisé et reste d’Alice ; clés exactes', async () => {
    const w = await monde();
    const c = await lire(w.adm, w.bilan);
    expect(Object.keys(c).sort()).toEqual([
      'activites',
      'arrete',
      'date_lecture',
      'lignes',
      'monnaie',
      'monnaie_directe',
      'projets',
      'ressources',
    ]);
    expect(c).toMatchObject({ date_lecture: J_DIRECT, monnaie: 'EUR', monnaie_directe: 'EUR' });
    expect(c.arrete).toMatchObject({ id: w.bilan, date_arrete: J_FEVRIER });
    expect(c.projets).toEqual([
      { projet_id: w.pt.id, code: 'PT', nom: 'Projet test' },
      { projet_id: w.q.id, code: 'Q', nom: 'Projet Q' },
    ]);
    expect(c.activites).toEqual([
      { element_id: w.a1.id, projet_id: w.pt.id, wbs: '1', nom: 'Conception' },
      { element_id: w.a2.id, projet_id: w.pt.id, wbs: '2', nom: 'Réalisation' },
      { element_id: w.b1.id, projet_id: w.q.id, wbs: '1', nom: 'Support' },
    ]);
    expect(c.ressources).toEqual([
      { ressource_id: w.alice.id, nom: 'Alice', actif: true },
      { ressource_id: w.dave.id, nom: 'Dave', actif: true },
      { ressource_id: w.erin.id, nom: 'Erin', actif: true },
    ]);
    expect(paire(c, w.a1.id, w.alice.id)).toEqual({
      projet_id: w.pt.id,
      element_id: w.a1.id,
      ressource_id: w.alice.id,
      bilan: m([2, 2.5, 4.5], [1000, 1300, 2300]),
      direct: m([3, 1.5, 4.5], [1400, 900, 2300]),
    });
  });

  it('CBD-3 : reste ajouté et activité nouvelle', async () => {
    const w = await monde();
    await planifier(ctx, w.a2.assignation, '2027-03-16', 1);
    const a3 = await activite(ctx, w.adm, w.pt.id, w.dave, 'Recette');
    await planifier(ctx, a3.assignation, '2027-03-17', 1);
    await planifier(ctx, a3.assignation, '2027-03-18', 1);
    const c = await lire(w.adm, w.bilan);
    expect(paire(c, w.a2.id, w.dave.id)).toMatchObject({
      bilan: m([2, 2, 4], [800, 400, 1200], true),
      direct: m([2, 3, 5], [800, 800, 1600], true),
    });
    expect(paire(c, a3.id, w.dave.id)).toMatchObject({
      bilan: m([0, 0, 0], [0, 0, 0]),
      direct: m([0, 2, 2], [0, 800, 800]),
    });
    expect(c.activites.map((a) => a.nom)).toEqual([
      'Conception',
      'Réalisation',
      'Recette',
      'Support',
    ]);
  });

  it('CBD-4 : projet supprimé : 0 en direct, noms du bilan', async () => {
    const w = await monde();
    await ctx.pool.query('DELETE FROM validation_feuille WHERE projet_id = $1', [w.q.id]);
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1', [w.b1.assignation]);
    await ctx.pool.query('DELETE FROM projet WHERE id = $1', [w.q.id]);
    const c = await lire(w.adm, w.bilan);
    expect(paire(c, w.b1.id, w.erin.id)).toMatchObject({
      bilan: m([1, 0, 1], [0, 0, 0]),
      direct: m([0, 0, 0], [0, 0, 0]),
    });
    expect(c.projets.map((p) => p.nom)).toEqual(['Projet test', 'Projet Q']);
    expect(c.activites.map((a) => a.nom)).toEqual(['Conception', 'Réalisation', 'Support']);
  });

  it('CBD-5 : portée des chefs de projet', async () => {
    const w = await monde();
    const deC = await lire(w.c, w.bilan);
    expect(deC.projets.map((p) => p.code)).toEqual(['PT']);
    expect(deC.ressources.map((r) => r.nom)).toEqual(['Alice', 'Dave']);
    expect(deC.lignes.map((l) => l.projet_id)).toEqual([w.pt.id, w.pt.id]);
    expect((await lire(w.h, w.bilan)).projets.map((p) => p.code)).toEqual(['Q']);
    await sansEffet(ctx, 404, () => appel(ctx, w.k).get(`/api/arretes/${w.bilan}/comparaison`));
    // bilan de C, puis PT confié à K : C lit encore son bilan, plus la comparaison
    const sien = await enregistrer(ctx, w.c, 'De C');
    await ctx.pool.query('UPDATE projet SET chef_id = $1 WHERE id = $2', [w.k.id, w.pt.id]);
    const bilan = await appel(ctx, w.c).get(`/api/arretes/${sien.id}?debut=2027-01`);
    expect(bilan.statusCode).toBe(200);
    for (const suite of ['', '/export']) {
      await sansEffet(ctx, 404, () =>
        appel(ctx, w.c).get(`/api/arretes/${sien.id}/comparaison${suite}`),
      );
    }
  });

  it('CBD-6 : refus, base inchangée ; la lecture n’écrit rien', async () => {
    const w = await monde();
    for (const suite of ['', '/export']) {
      const url = `/api/arretes/${w.bilan}/comparaison${suite}`;
      await sansEffet(ctx, 401, () => appel(ctx).get(url));
      await sansEffet(ctx, 403, () => appel(ctx, w.l).get(url));
      await sansEffet(ctx, 403, () => appel(ctx, w.alice).get(url));
      await sansEffet(ctx, 404, () =>
        appel(ctx, w.adm).get(`/api/arretes/999999/comparaison${suite}`),
      );
      await sansEffet(ctx, 404, () => appel(ctx, w.adm).get(`/api/arretes/x/comparaison${suite}`));
      await sansEffet(ctx, 200, () => appel(ctx, w.adm).get(url));
    }
  });

  it('CBD-7 : export ; monnaies différentes : montants vides', async () => {
    const w = await monde();
    const url = `/api/arretes/${w.bilan}/comparaison/export`;
    const r = await appel(ctx, w.c).get(url);
    expect(r.headers['content-disposition']).toContain(`comparaison-2027-02-15-${w.bilan}.csv`);
    const entete = (u: string) =>
      ['Réalisé', 'Reste', 'Terminaison']
        .flatMap((x) => ['bilan', 'direct', 'écart'].map((c) => `${x}, ${c} (${u})`))
        .join(';');
    const tete = `Projet;Activité;Ressource;${entete('j')};${entete('€')};Taux manquant`;
    expect(r.body).toBe(
      fichier([
        tete,
        'PT · Projet test;1 Conception;Alice;2;3;1;2,5;1,5;-1;4,5;4,5;0;1000;1400;400;1300;900;-400;2300;2300;0;non',
        'PT · Projet test;2 Réalisation;Dave;2;2;0;2;2;0;4;4;0;800;800;0;400;400;0;1200;1200;0;oui',
      ]),
    );
    await ctx.pool.query("UPDATE arrete SET monnaie = 'USD' WHERE id = $1", [w.bilan]);
    const autre = await appel(ctx, w.c).get(url);
    expect(autre.body.split('\r\n')[1]).toBe(
      'PT · Projet test;1 Conception;Alice;2;3;1;2,5;1,5;-1;4,5;4,5;0;;;;;;;;;;non',
    );
  });
});
