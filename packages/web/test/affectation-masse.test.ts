import { describe, expect, it } from 'vitest';
import {
  corpsAffectationMasse,
  filtrerRessources,
  texteRefusMasse,
  texteSuccesMasse,
} from '../src/affectationMasse.js';
import { ApiError } from '../src/api.js';

/**
 * Lot affectation-masse (D-450), SPEC §3 « Affectation en masse (affectation-masse, D-450) » point 7 : dialogue
 * « Affecter plusieurs ressources ». Valeurs recopiées de la SPEC.
 */
describe('affectation en masse, écran (D-450, AFW-n)', () => {
  it('AFW-1 : corps envoyé ; ni case ni équipe : message, rien d’envoyé', () => {
    expect(
      corpsAffectationMasse({
        coches: [3, 7],
        equipe: '',
        taux: '80',
        debut: '2027-01-04',
        fin: '',
      }),
    ).toEqual({ corps: { ressource_ids: [3, 7], taux: 80, date_debut: '2027-01-04' } });
    expect(
      corpsAffectationMasse({ coches: [], equipe: '5', taux: '100', debut: '', fin: '2027-06-30' }),
    ).toEqual({ corps: { equipe_id: 5, taux: 100, date_fin: '2027-06-30' } });
    expect(
      corpsAffectationMasse({ coches: [2], equipe: '5', taux: '100', debut: '', fin: '' }),
    ).toEqual({ corps: { ressource_ids: [2], equipe_id: 5, taux: 100 } });
    expect(
      corpsAffectationMasse({ coches: [], equipe: '', taux: '100', debut: '', fin: '' }),
    ).toEqual({
      erreur: 'Cochez au moins une ressource ou choisissez une équipe.',
    });
  });

  it('AFW-2 : texte du succès et des refus', () => {
    const r = (n: number, d: number, i: number) => ({
      creees: Array.from({ length: n }, () => ({})),
      deja_affectees: Array.from({ length: d }, (_, k) => k),
      ignorees: i,
    });
    expect(texteSuccesMasse(r(1, 0, 0))).toBe('1 ressource affectée.');
    expect(texteSuccesMasse(r(3, 0, 0))).toBe('3 ressources affectées.');
    expect(texteSuccesMasse(r(0, 0, 0))).toBe('0 ressource affectée.');
    expect(texteSuccesMasse(r(1, 1, 1))).toBe(
      '1 ressource affectée. 1 déjà affectée. 1 ignorée (non ressource ou inactive).',
    );
    expect(texteSuccesMasse(r(0, 2, 2))).toBe(
      '0 ressource affectée. 2 déjà affectées. 2 ignorées (non ressource ou inactive).',
    );
    expect(texteRefusMasse(new ApiError(422, 'Équipe inconnue'))).toBe(
      "Cette équipe n'existe plus.",
    );
    expect(texteRefusMasse(new ApiError(422, 'L’utilisateur n’est pas une ressource active'))).toBe(
      "Une ressource cochée n'est plus active.",
    );
    expect(texteRefusMasse(new ApiError(422, 'La date de fin précède la date de début'))).toBe(
      'La date de fin précède la date de début.',
    );
    expect(texteRefusMasse(new ApiError(500))).toBe(
      'Affectation impossible pour le moment. Réessayez.',
    );
  });

  it('AFW-3 : filtre sans casse ni accents ; une case cochée reste visible', () => {
    const liste = [
      { id: 1, nom: 'Ève Martin' },
      { id: 2, nom: 'Bob Durand' },
      { id: 3, nom: 'Carla Petit' },
    ];
    expect(filtrerRessources(liste, 'eve', []).map((u) => u.id)).toEqual([1]);
    expect(filtrerRessources(liste, 'DURAND', []).map((u) => u.id)).toEqual([2]);
    expect(filtrerRessources(liste, 'eve', [3]).map((u) => u.id)).toEqual([1, 3]);
    expect(filtrerRessources(liste, '  ', []).map((u) => u.id)).toEqual([1, 2, 3]);
  });

  it('AFW-4 : plafond de 500 ressources, refus du serveur et cases cochées (D-460)', () => {
    const PLAFOND = '500 ressources au plus à la fois.';
    expect(
      texteRefusMasse(new ApiError(422, 'Affectation limitée à 500 ressources à la fois')),
    ).toBe(PLAFOND);
    const coches = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
    const saisie = { equipe: '', taux: '100', debut: '', fin: '' };
    expect(corpsAffectationMasse({ ...saisie, coches: coches(501) })).toEqual({ erreur: PLAFOND });
    expect(corpsAffectationMasse({ ...saisie, coches: coches(500) })).toEqual({
      corps: { ressource_ids: coches(500), taux: 100 },
    });
  });
});
