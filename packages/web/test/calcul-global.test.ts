// Lot calcul-global (D-318) : logique pure de l'écran. CGW-1 à CGW-4.
// Textes recopiés de SPEC §6 « Calcul global (calcul-global, D-318) », points 5 à 8.
import { describe, expect, it } from 'vitest';
import { supprimerPreferenceRecalculAuto } from '../src/calcul/auto.js';
import { peutCalculer, phraseNombreProjets, texteDernierCalcul } from '../src/calcul/dernier.js';

describe('Calcul global : mention, phrase, préférence, bouton (D-318)', () => {
  it('CGW-1 : « Dernier calcul : JJ/MM/AAAA à HH:MM, par <nom> » en heure locale ; nom null ; aucun calcul', () => {
    // Instant construit en heure locale : le texte ne dépend pas du fuseau de la machine.
    const date = new Date(2026, 10, 30, 9, 5).toISOString();
    expect(
      texteDernierCalcul({ date, utilisateur_id: 3, nom: 'Chef Deux', d0: '2027-01-04' }),
    ).toBe('Dernier calcul : 30/11/2026 à 09:05, par Chef Deux');
    expect(texteDernierCalcul({ date, utilisateur_id: null, nom: null, d0: '2027-01-04' })).toBe(
      'Dernier calcul : 30/11/2026 à 09:05, par un utilisateur supprimé',
    );
    expect(texteDernierCalcul(null)).toBe('Aucun calcul');
    const soir = new Date(2027, 0, 4, 23, 59).toISOString();
    expect(texteDernierCalcul({ date: soir, utilisateur_id: 1, nom: 'A', d0: '2027-01-04' })).toBe(
      'Dernier calcul : 04/01/2027 à 23:59, par A',
    );
  });

  it('CGW-2 : « Tous les projets ouverts sont recalculés (N projets). », singulier pour 0 et 1', () => {
    expect(phraseNombreProjets(0)).toBe('Tous les projets ouverts sont recalculés (0 projet).');
    expect(phraseNombreProjets(1)).toBe('Tous les projets ouverts sont recalculés (1 projet).');
    expect(phraseNombreProjets(2)).toBe('Tous les projets ouverts sont recalculés (2 projets).');
    expect(phraseNombreProjets(12)).toBe('Tous les projets ouverts sont recalculés (12 projets).');
  });

  it('CGW-3 : préférence planersource.recalculAuto supprimée si présente ; stockage en panne sans erreur', () => {
    const valeurs = new Map([
      ['planersource.recalculAuto', '1'],
      ['autre', 'x'],
    ]);
    const supprimees: string[] = [];
    supprimerPreferenceRecalculAuto({
      removeItem: (cle: string) => {
        supprimees.push(cle);
        valeurs.delete(cle);
      },
    });
    expect(supprimees).toEqual(['planersource.recalculAuto']);
    expect([...valeurs.keys()]).toEqual(['autre']);
    expect(() =>
      supprimerPreferenceRecalculAuto({
        removeItem: () => {
          throw new Error('stockage indisponible');
        },
      }),
    ).not.toThrow();
  });

  it('CGW-4 : bouton « Calculer » : administrateur, leader métier, chef de projet ; jamais ressource', () => {
    expect(peutCalculer('administrateur')).toBe(true);
    expect(peutCalculer('leader_metier')).toBe(true);
    expect(peutCalculer('chef_de_projet')).toBe(true);
    expect(peutCalculer('ressource')).toBe(false);
    expect(peutCalculer(undefined)).toBe(false);
  });
});
