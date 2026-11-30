import { describe, expect, it } from 'vitest';
import { planifierLectures, porteSurcharge } from '../src/gantt/travail.js';

/*
 * Lot surcharge-accueil (D-312), contrat :
 *   gantt/travail.ts : porteSurcharge(elements) → boolean ; planifierLectures(vus, sources) → { lire, effacer }
 *     `elements` : { type, est_parent, drapeaux }[] d'un projet ; `vus` : projet → liste d'éléments déjà traitée ;
 *     `sources` : projet → liste d'éléments chargée. `lire` : projets dont la liste est nouvelle (autre référence)
 *     et porte `surcharge` ; `effacer` : projets dont la liste est nouvelle sans surcharge, ou absents de `sources`.
 * Règle : SPEC §6 « Jours rouges » (modifié par D-312) : un GET /travail par projet dont au moins une activité
 * feuille porte `surcharge`, après chaque chargement ; aucun appel pour les autres.
 */

const feuille = (surcharge: boolean) => ({
  type: 'activite' as const,
  est_parent: false,
  drapeaux: surcharge ? ['surcharge'] : [],
});

describe('jours rouges de l’Accueil : quels projets lire (D-312)', () => {
  it('SAW-1 : porteSurcharge vrai pour une activité feuille au drapeau « surcharge », faux sinon (parent seul, jalon, aucun drapeau, liste vide)', () => {
    expect(porteSurcharge([feuille(false), feuille(true)])).toBe(true);
    expect(porteSurcharge([feuille(false)])).toBe(false);
    expect(porteSurcharge([])).toBe(false);
    expect(porteSurcharge([{ type: 'activite', est_parent: true, drapeaux: ['surcharge'] }])).toBe(
      false,
    );
    expect(porteSurcharge([{ type: 'jalon', est_parent: false, drapeaux: ['surcharge'] }])).toBe(
      false,
    );
  });

  it('SAW-2 : planifierLectures lit les projets nouveaux ou rechargés qui portent la surcharge, efface les autres changés ou disparus, ne touche pas aux listes inchangées', () => {
    const rouge = [feuille(true)];
    const calme = [feuille(false)];
    const rougeRecharge = [feuille(true)];
    const vus = new Map<number, unknown>([
      [1, rouge],
      [2, calme],
      [3, rouge],
      [4, rouge],
    ]);
    const sources = new Map([
      [1, rouge], // inchangé : ni lu ni effacé
      [2, [feuille(false)]], // nouvelle liste sans surcharge : effacé
      [3, rougeRecharge], // rechargé avec surcharge : lu
      [5, [feuille(true)]], // nouveau avec surcharge : lu
      [6, [feuille(false)]], // nouveau sans surcharge : effacé, jamais lu
    ]);
    const plan = planifierLectures(vus, sources);
    expect(plan.lire).toEqual([3, 5]);
    expect(plan.effacer).toEqual([2, 4, 6]);
  });
});
