import { describe, expect, it } from 'vitest';
import { joursAccueil, type ProjetAccueil } from '../src/accueil/logique.js';
import type { ElementGantt } from '../src/gantt/GanttSvg.js';

/*
 * Lot accueil-client (D-370, SPEC §6 « Accueil : Gantt global » point 12, D-369).
 * La plage de l'Accueil inclut la date client des jalons chargés (clés absentes : rien).
 */

const projet: ProjetAccueil = {
  id: 1,
  code: 'A',
  nom: 'A',
  parent_id: null,
  est_modele: false,
  clos: false,
  date_debut: '2027-01-04',
  debut_planifie: '2027-01-06',
  fin_planifiee: '2027-02-03',
} as ProjetAccueil;

function element(
  id: number,
  type: 'jalon' | 'activite',
  extra: Partial<ElementGantt>,
): ElementGantt {
  return { id, nom: `E${id}`, type, drapeaux: [], ...extra } as ElementGantt;
}

describe('joursAccueil et date client (D-369)', () => {
  it('ACD-1 : la date client d’un jalon chargé entre dans les jours ; clé absente et activité : rien', () => {
    const charges = new Map<number, ElementGantt[]>([
      [
        1,
        [
          element(10, 'jalon', { date_planifiee: '2027-01-08', date_client: '2027-03-10' }),
          element(11, 'jalon', { date_planifiee: '2027-01-12' }),
          element(12, 'activite', { date_client: '2027-06-01' }),
        ],
      ],
    ]);
    const { jours } = joursAccueil([projet], charges);
    expect(jours).toContain('2027-03-10');
    expect(jours).not.toContain('2027-06-01');
    expect(jours.filter((j) => j === '2027-03-10')).toHaveLength(1);
    expect(jours).toContain('2027-01-12');
  });
});
