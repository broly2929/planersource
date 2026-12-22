import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Assignation, Entree, Ressource } from '../src/index.js';
import {
  activite,
  ALICE,
  assignationsSortie,
  at,
  BOB,
  cs,
  entree,
  erreur,
  J,
  projet,
  tache,
  trav,
  type Tache,
} from './helpers.js';

/**
 * Congés prévisionnels dans le calcul (SPEC §4 « Congés prévisionnels dans le calcul (conges-moteur, D-455) »),
 * cas CPM-1 à CPM-17. Valeurs recopiées de la SPEC.
 */
interface Abattement {
  debut: string;
  fin: string;
  charge: number;
}

const ab = (debut: number, fin: number, jours: number): Abattement => ({
  debut: J(debut),
  fin: J(fin),
  charge: cs(jours),
});

const ressources = (abattements?: Abattement[], alice: Partial<Ressource> = {}): Ressource[] => [
  {
    id: ALICE,
    capacite: 100,
    calendrierId: 1,
    ...(abattements ? { abattements } : {}),
    ...alice,
  } as Ressource,
  { id: BOB, capacite: 100, calendrierId: 1 },
];

const jeu = (
  abattements: Abattement[] | undefined,
  taches: Tache[],
  over: Partial<Entree> = {},
  alice: Partial<Ressource> = {},
): Entree => entree({ taches, ressources: ressources(abattements, alice), ...over });

const regul = { mode: 'REGUL', debutValide: J(4), finValide: J(15) } as const;

describe('congés prévisionnels dans le calcul (SPEC §4 D-455)', () => {
  it('CPM-1 : 2,1 j sur 21 jours ouvrés : 0,9 j par jour, aucun drapeau', () => {
    const s = calculer(jeu([ab(1, 31, 2.1)], [tache(1, ALICE, 4)]));
    expect(trav(s, 1)).toEqual(at({ 4: 90, 5: 90, 6: 90, 7: 90, 8: 40 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('CPM-2 : pleine capacité avant la période, réduite ensuite', () => {
    const s = calculer(jeu([ab(11, 31, 1.5)], [tache(1, ALICE, 6)]));
    expect(trav(s, 1)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100, 8: 100, 11: 90, 12: 10 }));
  });

  it('CPM-3 : l’abattement se répartit sur les seuls jours de présence', () => {
    const s = calculer(
      jeu(
        [ab(11, 22, 1)],
        [tache(1, ALICE, 2, { mode: 'START', debutValide: J(11) })],
        {},
        { absences: [11, 12, 13, 14, 15].map((n) => ({ jour: J(n), portion: 'journee' })) },
      ),
    );
    expect(trav(s, 1)).toEqual(at({ 18: 80, 19: 80, 20: 40 }));
  });

  it('CPM-4 : demi-journée d’absence : moitié, puis réduction', () => {
    const s = calculer(
      jeu(
        [ab(4, 8, 0.9)],
        [tache(1, ALICE, 3)],
        {},
        { absences: [{ jour: J(5), portion: 'matin' }] },
      ),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 80, 5: 40, 6: 80, 7: 80, 8: 20 }));
  });

  it('CPM-5 : plancher au centième', () => {
    const s = calculer(jeu([ab(4, 8, 0.52)], [tache(1, ALICE, 4)]));
    expect(trav(s, 1)).toEqual(at({ 4: 89, 5: 89, 6: 89, 7: 89, 8: 44 }));
  });

  it('CPM-6 : abattement de toute la capacité : rien sur la période', () => {
    const s = calculer(jeu([ab(4, 8, 5)], [tache(1, ALICE, 1)]));
    expect(trav(s, 1)).toEqual(at({ 11: 100 }));
  });

  it('CPM-7 : plafond de projet de la semaine sur la capacité réduite', () => {
    const s = calculer(
      jeu([ab(4, 15, 1)], [tache(1, ALICE, 3)], {
        projets: [projet(1, { affectations: [{ ressourceId: ALICE, taux: 5000 }] })],
      }),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 90, 5: 90, 6: 45, 11: 75 }));
  });

  it('CPM-8 : plafond d’assignation sur la capacité réduite', () => {
    const s = calculer(jeu([ab(4, 8, 0.5)], [tache(1, ALICE, 2, {}, { taux: 5000 })]));
    expect(trav(s, 1)).toEqual(at({ 4: 45, 5: 45, 6: 45, 7: 45, 8: 20 }));
  });

  it('CPM-9 : charge depuis le taux : part des jours réduits, aucun retard', () => {
    const champ: Partial<Assignation> = { taux: 3000, chargeDepuisTaux: true };
    const s = calculer(jeu([ab(11, 15, 0.52)], [tache(1, ALICE, 0, regul, champ)]));
    expect(trav(s, 1)).toEqual(
      at({ 4: 30, 5: 30, 6: 30, 7: 30, 8: 30, 11: 26, 12: 26, 13: 26, 14: 26, 15: 26 }),
    );
    expect(activite(s, 1).charge).toBe(cs(2.8));
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('CPM-10 : cible REGUL proportionnelle à la capacité de chaque jour', () => {
    const s = calculer(jeu([ab(11, 15, 0.5)], [tache(1, ALICE, 4.75, regul)]));
    expect(trav(s, 1)).toEqual(
      at({ 4: 50, 5: 50, 6: 50, 7: 50, 8: 50, 11: 45, 12: 45, 13: 45, 14: 45, 15: 45 }),
    );
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('CPM-17 : cible FDUR proportionnelle à la capacité de chaque jour', () => {
    const fdur = { mode: 'FDUR', debutValide: J(4), dureeValidee: 10 } as const;
    const s = calculer(jeu([ab(11, 15, 0.5)], [tache(1, ALICE, 4.75, fdur)]));
    expect(trav(s, 1)).toEqual(
      at({ 4: 50, 5: 50, 6: 50, 7: 50, 8: 50, 11: 45, 12: 45, 13: 45, 14: 45, 15: 45 }),
    );
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('CPM-11 : DDUR : charge et drapeau inchangés, capacité réduite pour les autres', () => {
    const s = calculer(
      jeu(
        [ab(4, 8, 0.5)],
        [tache(1, ALICE, 2, { mode: 'DDUR', dureeValidee: 2 }), tache(2, ALICE, 1)],
      ),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 100, 5: 100 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
    expect(s.travail.every((t) => t.surcharge === 0)).toBe(true);
    expect(trav(s, 2)).toEqual(at({ 6: 90, 7: 10 }));
  });

  it('CPM-12 : MAN : saisie d’une journée sans surcharge', () => {
    const s = calculer(
      jeu([ab(4, 8, 0.5)], [tache(1, ALICE, 1, { mode: 'MAN' })], {
        saisies: (['matin', 'apres_midi'] as const).map((demiJournee) => ({
          assignationId: 1,
          jour: J(5),
          demiJournee,
          charge: 50,
        })),
      }),
    );
    expect(trav(s, 1)).toEqual(at({ 5: 100 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('CPM-13 : temps restant : capacité réduite', () => {
    const s = calculer(
      jeu(
        [ab(4, 8, 0.5)],
        [tache(1, ALICE, 0, { ...regul, finValide: J(8) }, { tempsRestant: true })],
      ),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 90, 5: 90, 6: 90, 7: 90, 8: 90 }));
    expect(assignationsSortie(s)).toEqual([{ id: 1, reste: cs(4.5), charge: cs(4.5) }]);
  });

  it('CPM-14 : charge d’équipe : capacité réduite', () => {
    const s = calculer(
      jeu([ab(4, 8, 0.5)], [tache(1, ALICE, 0, { mode: 'EQUIPE', resteCommun: cs(2) })]),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 90, 5: 90, 6: 20 }));
  });

  it('CPM-15 : sans abattement, liste vide ou période sans effet : sorties identiques', () => {
    const taches = () => [tache(1, ALICE, 4)];
    const sans = calculer(jeu(undefined, taches()));
    expect(trav(sans, 1)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(calculer(jeu([], taches()))).toEqual(sans);
    const fevrier = [{ debut: '2027-02-01', fin: '2027-02-28', charge: cs(2) }];
    expect(calculer(jeu(fevrier, taches()))).toEqual(sans);
  });

  it('CPM-16 : abattements incohérents : entree_invalide, id de la ressource', () => {
    const mauvais = [
      [{ ...ab(4, 8, 1), charge: -1 }],
      [{ ...ab(4, 8, 1), charge: 0.5 }],
      [ab(8, 4, 1)],
      [ab(4, 8, 1), ab(8, 12, 1)],
    ];
    for (const m of mauvais) {
      const e = erreur(jeu(m, [tache(11, BOB, 1)]));
      expect([e.code, e.ids], JSON.stringify(m)).toEqual(['entree_invalide', [ALICE]]);
    }
  });
});
