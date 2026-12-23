import { describe, expect, it } from 'vitest';
import type { ElementGantt } from '../src/gantt/GanttSvg.js';
import { ancetres, elementsVisibles, parentes, toutDeplie } from '../src/gantt/repli.js';

/*
 * Lot repli-gantt (D-504, SPEC §6 « Repli des activités dans le Gantt d'un projet »). Contrat de gantt/repli.ts :
 *   parentes(elements) → Set des activités qui ont au moins un enfant
 *   elementsVisibles(elements, deplies) → éléments dont tous les parents sont dépliés, dans l'ordre reçu
 *   ancetres(elements, id) → parents, du plus proche au plus haut
 *   toutDeplie(parentes, deplies) → vrai si toutes les activités parentes sont dépliées
 */
const el = (id: number, parent_id: number | null, type: 'activite' | 'jalon' = 'activite') =>
  ({ id, parent_id, type, nom: `E${id}` }) as ElementGantt;

/** 1 (2 (3), 4), 5 (6 jalon), 7 */
const ELEMENTS = [
  el(1, null),
  el(2, 1),
  el(3, 2),
  el(4, 1),
  el(5, null),
  el(6, 5, 'jalon'),
  el(7, null),
];
const visibles = (...deplies: number[]) =>
  elementsVisibles(ELEMENTS, new Set(deplies)).map((e) => e.id);

describe('Repli du Gantt d’un projet (RGA-1 à RGA-4)', () => {
  it('RGA-1 : activités parentes : un enfant activité ou jalon', () => {
    expect([...parentes(ELEMENTS)].sort()).toEqual([1, 2, 5]);
    expect(parentes([el(1, null)]).size).toBe(0);
  });

  it('RGA-2 : lignes visibles', () => {
    expect(visibles()).toEqual([1, 5, 7]);
    expect(visibles(1)).toEqual([1, 2, 4, 5, 7]);
    expect(visibles(2)).toEqual([1, 5, 7]);
    expect(visibles(1, 2)).toEqual([1, 2, 3, 4, 5, 7]);
    expect(visibles(5)).toEqual([1, 5, 6, 7]);
  });

  it('RGA-3 : parents du plus proche au plus haut', () => {
    expect(ancetres(ELEMENTS, 3)).toEqual([2, 1]);
    expect(ancetres(ELEMENTS, 6)).toEqual([5]);
    expect(ancetres(ELEMENTS, 1)).toEqual([]);
    expect(ancetres(ELEMENTS, 99)).toEqual([]);
  });

  it('RGA-4 : tout déplié seulement si toutes les parentes le sont', () => {
    const p = parentes(ELEMENTS);
    expect(toutDeplie(p, new Set())).toBe(false);
    expect(toutDeplie(p, new Set([1, 2]))).toBe(false);
    expect(toutDeplie(p, new Set([1, 2, 5]))).toBe(true);
  });
});
