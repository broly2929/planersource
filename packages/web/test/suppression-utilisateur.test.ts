import { describe, expect, it } from 'vitest';
import { libelleRessource } from '../src/plan-de-charge/logique.js';
import { lignesRefusSuppression } from '../src/utilisateurs/suppression.js';

/*
 * Lot suppression-utilisateur (D-326), écran (SPEC §2 « Suppression d'un utilisateur », point 6) : SUW-1 et SUW-2.
 * Textes recopiés de la SPEC.
 */
describe('refus de suppression (D-326)', () => {
  it('SUW-1 : soi_meme et dernier_administrateur', () => {
    expect(lignesRefusSuppression('Alice', { code: 'soi_meme' })).toEqual([
      'Vous ne pouvez pas vous supprimer.',
    ]);
    expect(lignesRefusSuppression('Alice', { code: 'dernier_administrateur' })).toEqual([
      'Il doit rester un administrateur actif.',
    ]);
  });

  it('SUW-2 : utilisateur_bloque, une ligne par motif présent, nombres au format français', () => {
    const tout = lignesRefusSuppression('Chef R', {
      code: 'utilisateur_bloque',
      motifs: {
        feuille_soumise: [{ lundi: '2027-01-11' }, { lundi: '2027-01-18' }],
        reste_a_faire: {
          activites: [
            { id: 1, wbs: '2', nom: 'Suite', projet_id: 5, projet_code: 'P1', reste: 1.5 },
            { id: 2, wbs: '1.1', nom: 'Étude', projet_id: 6, projet_code: 'P2', reste: 1 },
          ],
          total: 2.5,
        },
        chef_projet: [
          { id: 5, code: 'P1', nom: 'Projet un' },
          { id: 6, code: 'P2', nom: 'Projet deux' },
        ],
      },
    });
    expect(tout).toEqual([
      'Chef R ne peut pas être supprimé.',
      'Chef des projets : P1, P2',
      'Reste à faire : 2,5 j sur 2 activités : 2 Suite (P1), 1.1 Étude (P2)',
      'Feuilles soumises non validées : semaines du 11/01/2027, 18/01/2027',
    ]);
    expect(
      lignesRefusSuppression('Bob', {
        code: 'utilisateur_bloque',
        motifs: {
          reste_a_faire: {
            activites: [
              { id: 1, wbs: '2', nom: 'Suite', projet_id: 5, projet_code: 'P1', reste: 3 },
            ],
            total: 3,
          },
        },
      }),
    ).toEqual([
      'Bob ne peut pas être supprimé.',
      'Reste à faire : 3 j sur 1 activité : 2 Suite (P1)',
    ]);
  });

  it('SUW-3 : libelleRessource : « (inactif) » seulement pour un utilisateur inactif non supprimé', () => {
    expect(libelleRessource('Alice', true)).toBe('Alice');
    expect(libelleRessource('Alice', false)).toBe('Alice (inactif)');
    expect(libelleRessource('Alice (supprimé)', false)).toBe('Alice (supprimé)');
  });
});
