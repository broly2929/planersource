// Lot imputation-auto-3 (D-421) : IAD-1 à IAD-12. Déclencheurs du rattrapage (SPEC §4 point 35 amendé), cas IA-27 à IA-35.
// Jeu IA de SPEC §4 point 43 ; valeurs : 0,30 j par jour ouvré, J = 15/01/2027 sauf mention. La situation du porteur :
// projet commençant le jour J, activité REGUL depuis plusieurs jours ouvrés, seul J imputé.
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, creerActeur, creerCalendrier, creerProjet } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import {
  auto,
  cree,
  horloge,
  imputations,
  j,
  jeuIA,
  OUVRES_04_15,
  reel,
  type OptionsIA,
} from './imputation-auto-helpers.js';

const OUVRES_07_15 = [7, 8, 11, 12, 13, 14, 15].map(j);

/** Situation du porteur : projet commençant le 15/01, fenêtre depuis le 07/01 ; seul le 15/01 est imputé. */
const situationPorteur = (ctx: TestCtx, o: OptionsIA = {}) =>
  jeuIA(ctx, {
    debut: j(7),
    ...o,
    avant: async (m) => {
      await ctx.pool.query('UPDATE projet SET date_debut = $2 WHERE id = $1', [m.projetId, j(15)]);
      await o.avant?.(m);
    },
  });

/** Charge assignée = réel + reste (invariant D-324), lue en base. */
async function invariant(ctx: TestCtx, id: number): Promise<{ reel: string; reste: string }> {
  const { rows } = await ctx.pool.query<{
    reel: string;
    reste: string;
    ok: boolean;
  }>(
    `SELECT charge_reelle::text AS reel, reste_a_faire::text AS reste,
            charge_assignee = charge_reelle + reste_a_faire AS ok
       FROM assignation WHERE id = $1`,
    [id],
  );
  expect(rows[0]!.ok).toBe(true);
  return { reel: rows[0]!.reel, reste: rows[0]!.reste };
}

/** Efface les imputations de l'assignation, pour prouver qu'un refus ou une portée ne rattrape rien. */
const effacer = (ctx: TestCtx, id: number) =>
  ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1 AND jour < $2', [id, j(15)]);

describe('imputation automatique, déclencheurs du rattrapage (SPEC §4 point 35, D-421, IA-27 à IA-35)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('IAD-1 : date de début du projet reculée au 01/01 : jours remplis sans réenregistrer l’assignation (IA-27)', async () => {
    const m = await situationPorteur(ctx);
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([j(15)], '0.30'));
    const res = await appel(ctx, m.admin).patch(`/api/projets/${m.projetId}`, {
      date_debut: '2027-01-01',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_07_15, '0.30'));
    expect((await invariant(ctx, m.id)).reel).toBe('2.10');
    expect(await reel(ctx, m.id)).toBe('2.10');
  });

  it('IAD-2 : projet clos puis rouvert : rien pendant la clôture, jours remplis à la réouverture (IA-28)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.projetId]);
    horloge.jour = j(20);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    const rouvert = await appel(ctx, m.admin).patch(`/api/projets/${m.projetId}`, { clos: false });
    expect(rouvert.statusCode, rouvert.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(
      auto([...OUVRES_04_15, j(18), j(19), j(20)], '0.30'),
    );
    expect(await reel(ctx, m.id)).toBe('3.90');
  });

  it('IAD-3 : parent clos rouvert : le sous-projet est rattrapé ; déplacement sous un parent ouvert aussi (IA-29)', async () => {
    let parentId = 0;
    let autreId = 0;
    const m = await jeuIA(ctx, {
      avant: async (x) => {
        const q = await creerProjet(ctx, x.admin, { date_debut: '2027-01-01' });
        const r = await creerProjet(ctx, x.admin, { date_debut: '2027-01-01' });
        parentId = q.id;
        autreId = r.id;
        await ctx.pool.query('UPDATE projet SET parent_id = $2 WHERE id = $1', [x.projetId, q.id]);
      },
    });
    cree(m);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [parentId]);
    horloge.jour = j(20);
    const rouvert = await appel(ctx, m.admin).patch(`/api/projets/${parentId}`, { clos: false });
    expect(rouvert.statusCode, rouvert.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(
      auto([...OUVRES_04_15, j(18), j(19), j(20)], '0.30'),
    );
    // déplacement : le sous-projet, sous un parent clos (SQL), est rattaché à un parent ouvert
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [parentId]);
    horloge.jour = j(22);
    const deplace = await appel(ctx, m.admin).patch(`/api/projets/${m.projetId}`, {
      parent_id: autreId,
    });
    expect(deplace.statusCode, deplace.body).toBe(200);
    expect((await imputations(ctx, m.id)).map((l) => l.jour)).toEqual([
      ...OUVRES_04_15,
      j(18),
      j(19),
      j(20),
      j(21),
      j(22),
    ]);
  });

  it('IAD-4 : début validé puis fin validée de l’activité modifiés : jours remplis (IA-30)', async () => {
    const m = await jeuIA(ctx, { debut: j(11) });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([11, 12, 13, 14, 15].map(j), '0.30'));
    const debut = await appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
      debut_valide: j(7),
    });
    expect(debut.statusCode, debut.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_07_15, '0.30'));
    expect(await reel(ctx, m.id)).toBe('2.10');
    horloge.jour = j(20);
    const fin = await appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
      fin_valide: j(20),
    });
    expect(fin.statusCode, fin.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(
      auto([...OUVRES_07_15, j(18), j(19), j(20)], '0.30'),
    );
    expect(await reel(ctx, m.id)).toBe('3.00');
  });

  it('IAD-5-r1 : activité rouverte : jours remplis ; passée en ASAP : case décochée, aucune ligne nouvelle (IA-31)', async () => {
    const m = await jeuIA(ctx, {
      avant: async (x) =>
        void (await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [
          x.activiteId,
        ])),
    });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual([]);
    const rouverte = await appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
      close: false,
    });
    expect(rouverte.statusCode, rouverte.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    horloge.jour = j(20);
    const asap = await appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
      mode: 'ASAP',
    });
    expect(asap.statusCode, asap.body).toBe(200);
    const { rows } = await ctx.pool.query<{ imputation_auto: boolean }>(
      'SELECT imputation_auto FROM assignation WHERE id = $1',
      [m.id],
    );
    expect(rows[0]!.imputation_auto).toBe(false);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
  });

  it('IAD-6-r1 : activité assignée déplacée sous une autre activité : jours manquants remplis (IA-35)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const groupe = await creerActivite(ctx, m.admin, m.projetId, { nom: 'Groupe' });
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1', [m.id]);
    await ctx.pool.query('UPDATE assignation SET charge_reelle = 0 WHERE id = $1', [m.id]);
    const res = await appel(ctx, m.admin).post(`/api/elements/${m.activiteId}/deplacer`, {
      parent_id: groupe.id,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    expect(await reel(ctx, m.id)).toBe('3.00');
  });

  it('IAD-7 : affectation : début reculé remplit, fin raccourcie ne retire rien, suppression refusée (IA-32)', async () => {
    const m = await jeuIA(ctx, {
      avant: async (x) =>
        void (await ctx.pool.query(
          'UPDATE affectation_projet SET date_debut = $2, date_fin = $3 WHERE projet_id = $1',
          [x.projetId, j(11), j(29)],
        )),
    });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([11, 12, 13, 14, 15].map(j), '0.30'));
    const { rows } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM affectation_projet WHERE projet_id = $1',
      [m.projetId],
    );
    const affId = rows[0]!.id;
    const recule = await appel(ctx, m.admin).patch(`/api/affectations/${affId}`, {
      date_debut: j(4),
    });
    expect(recule.statusCode, recule.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    const court = await appel(ctx, m.admin).patch(`/api/affectations/${affId}`, {
      date_fin: j(14),
    });
    expect(court.statusCode, court.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    const avant = await empreinte(ctx);
    const suppression = await appel(ctx, m.admin).delete(`/api/affectations/${affId}`);
    expect(suppression.statusCode, suppression.body).toBe(409);
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('IAD-8 : création d’une affectation d’une autre ressource : l’assignation existante n’est pas rattrapée', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    await effacer(ctx, m.id);
    const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
    const res = await appel(ctx, m.admin).post(`/api/projets/${m.projetId}/affectations`, {
      ressource_id: bob.id,
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(await imputations(ctx, m.id)).toEqual(auto([j(15)], '0.30'));
  });

  it('IAD-9 : ressource réactivée : jours remplis ; capacité 0,5 : ligne d’aujourd’hui recalculée (IA-33)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [m.alice.id]);
    await effacer(ctx, m.id);
    const reactive = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.alice.id}`, {
      actif: true,
    });
    expect(reactive.statusCode, reactive.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    const cap = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.alice.id}`, {
      capacite: 0.5,
    });
    expect(cap.statusCode, cap.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual([
      ...auto(OUVRES_04_15.slice(0, 9), '0.30'),
      { jour: j(15), charge: '0.15', automatique: true },
    ]);
    expect((await invariant(ctx, m.id)).reel).toBe('2.85');
  });

  it('IAD-10 : calendrier de la ressource changé (samedi travaillé) : jours manquants remplis', async () => {
    const m = await jeuIA(ctx, { debut: j(4) });
    cree(m);
    horloge.jour = j(16);
    const cal = await creerCalendrier(ctx, m.admin, { jours_travailles: [1, 2, 3, 4, 5, 6] });
    const res = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.alice.id}`, {
      calendrier_id: cal.id,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect((await imputations(ctx, m.id)).map((l) => l.jour)).toEqual([
      j(4),
      j(5),
      j(6),
      j(7),
      j(8),
      j(9),
      j(11),
      j(12),
      j(13),
      j(14),
      j(15),
      j(16),
    ]);
  });

  it('IAD-11 : écriture refusée (403, 404, 422) : aucun rattrapage, base inchangée (IA-34)', async () => {
    const m = await situationPorteur(ctx);
    cree(m);
    const autre = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
    const refus: [string, () => Promise<{ statusCode: number }>, number][] = [
      [
        'projet 403',
        () => appel(ctx, autre).patch(`/api/projets/${m.projetId}`, { date_debut: '2027-01-01' }),
        403,
      ],
      [
        'projet 404',
        () => appel(ctx, m.admin).patch('/api/projets/999999', { date_debut: '2027-01-01' }),
        404,
      ],
      [
        'activité 403',
        () => appel(ctx, autre).patch(`/api/activites/${m.activiteId}`, { debut_valide: j(5) }),
        403,
      ],
      [
        'activité 422',
        () =>
          appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
            debut_valide: j(30),
            fin_valide: j(5),
          }),
        422,
      ],
      [
        'utilisateur 422',
        () =>
          appel(ctx, m.admin).patch(`/api/utilisateurs/${m.alice.id}`, { calendrier_id: 999999 }),
        422,
      ],
    ];
    await ctx.pool.query('UPDATE projet SET date_debut = $2 WHERE id = $1', [
      m.projetId,
      '2027-01-01',
    ]);
    for (const [nom, envoyer, statut] of refus) {
      const avant = await empreinte(ctx);
      const res = await envoyer();
      expect(res.statusCode, nom).toBe(statut);
      expect(await empreinte(ctx), nom).toEqual(avant);
    }
    expect(await imputations(ctx, m.id)).toEqual(auto([j(15)], '0.30'));
  });

  it('IAD-12 : portée : le PATCH d’un projet ne rattrape pas l’assignation d’un autre projet', async () => {
    const a = await jeuIA(ctx);
    cree(a);
    await effacer(ctx, a.id);
    const autreProjet = await creerProjet(ctx, a.admin, { date_debut: '2027-01-01' });
    const res = await appel(ctx, a.admin).patch(`/api/projets/${autreProjet.id}`, {
      date_debut: '2027-01-02',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(await imputations(ctx, a.id)).toEqual(auto([j(15)], '0.30'));
    // le PATCH du projet de l'assignation, lui, rattrape
    const propre = await appel(ctx, a.admin).patch(`/api/projets/${a.projetId}`, {
      date_debut: '2027-01-02',
    });
    expect(propre.statusCode, propre.body).toBe(200);
    expect(await imputations(ctx, a.id)).toEqual(auto(OUVRES_04_15, '0.30'));
  });
});
