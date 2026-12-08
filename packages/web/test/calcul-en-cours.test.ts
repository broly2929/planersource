import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { messageErreur, texteRefusGeste } from '../src/screens/projet/commun.js';

/*
 * Lot rapidite-1 (D-412 (0), (4), SEC-41) : verrou de planification attendu plus de 5 s → 503
 * { erreur: 'Calcul en cours, réessayez' }. L'écran affiche ce message à la place des autres refus.
 */
describe('refus « Calcul en cours, réessayez » (D-412 (4))', () => {
  it('VGRW-1 : la 503 du verrou donne son message ; une autre 503 garde le texte actuel', () => {
    const verrou = new ApiError(503, 'Calcul en cours, réessayez');
    expect(messageErreur(verrou, 'Cette dépendance existe déjà.', 'element')).toBe(
      'Calcul en cours, réessayez',
    );
    expect(texteRefusGeste(verrou)).toBe('Calcul en cours, réessayez');
    const autre = new ApiError(503, 'Service occupé');
    expect(messageErreur(autre)).toBe('Opération impossible pour le moment. Réessayez.');
    expect(texteRefusGeste(autre)).toBe('Modification impossible pour le moment. Réessayez.');
  });
});
