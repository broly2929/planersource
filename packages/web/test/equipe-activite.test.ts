import { describe, expect, it } from 'vitest';
import {
  corpsEquipe,
  equipeChoisie,
  optionsEquipes,
  texteRefusEquipe,
  texteSuccesEquipe,
} from '../src/assignationEquipe.js';
import { ApiError } from '../src/api.js';

/** Lot equipe-activite (D-494), SPEC §3 « Assigner une équipe à une activité » point 6. Valeurs recopiées de la SPEC. */
describe('assigner une équipe, écran (D-494, AEQW-n)', () => {
  it('AEQW-1 : choix proposés, équipe reconnue, corps envoyé', () => {
    const options = optionsEquipes([
      { id: 7, nom: 'Études' },
      { id: 3, nom: 'Dév' },
    ]);
    expect(options.map((o) => o.label)).toEqual([
      'Équipe Dév (tous ses membres)',
      'Équipe Études (tous ses membres)',
    ]);
    expect(options.map((o) => equipeChoisie(o.value))).toEqual([3, 7]);
    expect(equipeChoisie('12')).toBeNull();
    expect(equipeChoisie('')).toBeNull();
    const saisie = { equipeId: 3, charge: '5', taux: '80', depuisTaux: false, affecter: true };
    expect(corpsEquipe(saisie, false)).toEqual({
      equipe_id: 3,
      charge_assignee: 5,
      taux: 80,
      affecter: true,
    });
    expect(
      corpsEquipe({ ...saisie, charge: '', depuisTaux: true, affecter: false }, false),
    ).toEqual({
      equipe_id: 3,
      charge_assignee: 0,
      taux: 80,
      charge_depuis_taux: true,
      affecter: false,
    });
    expect(corpsEquipe(saisie, true)).toMatchObject({ charge_assignee: 0 });
  });

  it('AEQW-2 : texte du succès et des refus', () => {
    const r = (n: number, a: number, m: number, p: number, k: number) =>
      texteSuccesEquipe({
        creees: Array.from({ length: n }, () => ({})),
        affectees: a,
        deja_assignees: m,
        non_affectees: p,
        ignorees: k,
      });
    expect(r(0, 0, 0, 0, 0)).toBe('0 ressource assignée.');
    expect(r(1, 1, 1, 1, 1)).toBe(
      '1 ressource assignée. 1 affectée au projet. 1 déjà assignée. 1 non affectée au projet. 1 ignorée (non ressource ou inactive).',
    );
    expect(r(3, 2, 2, 2, 2)).toBe(
      '3 ressources assignées. 2 affectées au projet. 2 déjà assignées. 2 non affectées au projet. 2 ignorées (non ressource ou inactive).',
    );
    expect(texteRefusEquipe(new ApiError(422, 'Équipe inconnue'))).toBe(
      "Cette équipe n'existe plus.",
    );
    expect(
      texteRefusEquipe(new ApiError(422, 'Affectation limitée à 500 ressources à la fois')),
    ).toBe('500 ressources au plus à la fois.');
  });
});
