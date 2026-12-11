import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Assignation, Entree, Ressource, Sortie } from '../src/index.js';
import { activite, ALICE, at, BOB, cs, entree, J, projet, tache, trav } from './helpers.js';

/**
 * Passe C, temps restant (SPEC §5.2 point 3 ; §4 « Imputation automatique au temps restant (imputation-auto-4,
 * D-423) », point 54, cas TRM-1 à TRM-7). Jeu de §5.5 ; activité REGUL 1 du 04/01 au 15/01, assignation 1 d'Alice,
 * taux 100 %, charge 0, `tempsRestant` vrai. Valeurs recopiées de la SPEC.
 */
const TR = { tempsRestant: true } as unknown as Partial<Assignation>;

type SortieCharge = { id: number; reste: number; charge?: number };
const sortieDe = (s: Sortie, id: number): SortieCharge =>
  (s.assignations as SortieCharge[]).find((a) => a.id === id)!;

const ressources = (alice: Record<string, unknown> = {}): Ressource[] =>
  [
    { id: ALICE, capacite: 100, calendrierId: 1, ...alice },
    { id: BOB, capacite: 100, calendrierId: 1 },
  ] as unknown as Ressource[];

/** Travail externe de TRM-1 : 04/01 1 j, 05/01 0,5 j, 06/01 0,2 j, 07/01 0,3 j. */
const EXTERNE = [
  { ressourceId: ALICE, jour: J(4), charge: 100 },
  { ressourceId: ALICE, jour: J(5), charge: 50 },
  { ressourceId: ALICE, jour: J(6), charge: 20 },
  { ressourceId: ALICE, jour: J(7), charge: 30 },
];
const ABSENCE_08 = { jour: J(8), portion: 'journee' };

function jeu(
  ass: Partial<Assignation> = {},
  over: Partial<Entree> & { taches?: ReturnType<typeof tache>[] } = {},
  alice: Record<string, unknown> = { absences: [ABSENCE_08] },
): Entree {
  const { taches = [], ...reste } = over;
  return entree({
    taches: [
      tache(1, ALICE, 0, { mode: 'REGUL', debutValide: J(4), finValide: J(15) }, { ...TR, ...ass }),
      ...taches,
    ],
    travailExterne: EXTERNE,
    ressources: ressources(alice),
    ...reste,
  });
}

describe('passe C, temps restant (SPEC §5.2 point 3, D-423, TRM-n)', () => {
  it('TRM-1 : 05/01 0,5 ; 06/01 0,8 ; 07/01 0,7 ; 11 au 15/01 1 j ; reste 7 j, charge 7 j ; activité du 05 au 15/01', () => {
    const s = calculer(jeu());
    expect(trav(s, 1)).toEqual(
      at({ 5: 50, 6: 80, 7: 70, 11: 100, 12: 100, 13: 100, 14: 100, 15: 100 }),
    );
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(7), charge: cs(7) });
    expect([activite(s, 1).debut, activite(s, 1).fin]).toEqual([J(5), J(15)]);
  });

  it('TRM-2 : ASAP 2 (Alice 3 j) identique au calcul sans l’assignation 1 ; assignation 1 : 12 au 15/01 1 j, reste 4 j', () => {
    const asap = tache(2, ALICE, 3);
    const s = calculer(jeu({}, { taches: [asap] }));
    expect(trav(s, 2)).toEqual(at({ 5: 50, 6: 80, 7: 70, 11: 100 }));
    const sans = jeu({}, { taches: [asap] });
    sans.assignations = sans.assignations.filter((a) => a.id !== 1);
    const t = calculer(sans);
    expect(trav(t, 2)).toEqual(trav(s, 2));
    expect(activite(t, 2)).toEqual(activite(s, 2));
    expect(trav(s, 1)).toEqual(at({ 12: 100, 13: 100, 14: 100, 15: 100 }));
    expect(sortieDe(s, 1).reste).toBe(cs(4));
  });

  it('TRM-3 : taux 50 % : 05, 06, 07/01 et 11 au 15/01 0,5 j ; reste 4 j', () => {
    const s = calculer(jeu({ taux: 5000 }));
    expect(trav(s, 1)).toEqual(at({ 5: 50, 6: 50, 7: 50, 11: 50, 12: 50, 13: 50, 14: 50, 15: 50 }));
    expect(sortieDe(s, 1).reste).toBe(cs(4));
  });

  it('TRM-4 : matin du 12/01 en plus : 12/01 0,5 j ; reste 6,5 j', () => {
    const s = calculer(jeu({}, {}, { absences: [ABSENCE_08, { jour: J(12), portion: 'matin' }] }));
    expect(trav(s, 1)).toEqual(
      at({ 5: 50, 6: 80, 7: 70, 11: 100, 12: 50, 13: 100, 14: 100, 15: 100 }),
    );
    expect(sortieDe(s, 1).reste).toBe(cs(6.5));
  });

  it('TRM-5 : affectation jusqu’au 12/01 : 05, 06, 07, 11 et 12/01 seulement ; reste 4 j', () => {
    const s = calculer(
      jeu(
        {},
        {
          projets: [
            projet(1, {
              affectations: [
                { ressourceId: ALICE, taux: 10000, fin: J(12) },
                { ressourceId: BOB, taux: 10000 },
              ],
            }),
          ],
        },
      ),
    );
    expect(trav(s, 1)).toEqual(at({ 5: 50, 6: 80, 7: 70, 11: 100, 12: 100 }));
    expect(sortieDe(s, 1).reste).toBe(cs(4));
  });

  it('TRM-6 : D0 = 11/01, taux 50 %, réel 0,5 j le 11/01 : rien le 11/01, 12 au 15/01 0,5 j ; reste 2 j, charge 2,5 j', () => {
    const e = entree({
      d0: J(11),
      taches: [
        tache(
          1,
          ALICE,
          0,
          { mode: 'REGUL', debutValide: J(4), finValide: J(15) },
          { ...TR, taux: 5000, chargeReelle: 50, charge: 50 },
        ),
      ],
      travailReel: [{ assignationId: 1, jour: J(11), charge: 50 }],
    });
    const s = calculer(e);
    expect(trav(s, 1)).toEqual(at({ 12: 50, 13: 50, 14: 50, 15: 50 }));
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(2), charge: cs(2.5) });
  });

  it('TRM-7 : activité ASAP, Alice 3 j, tempsRestant vrai : identique au calcul sans le champ, pas de clé charge', () => {
    const avec = calculer(entree({ taches: [tache(1, ALICE, 3, {}, TR)] }));
    const sans = calculer(entree({ taches: [tache(1, ALICE, 3)] }));
    expect(trav(avec, 1)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(avec).toEqual(sans);
    expect(sortieDe(avec, 1)).toEqual({ id: 1, reste: cs(3) });
  });
});
