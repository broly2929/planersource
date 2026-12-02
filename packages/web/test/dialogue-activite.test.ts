// Dialogue d'activité à onglets (D-323) : DAW-1 à DAW-4. Onglet à ouvrir pour le premier champ invalide
// (SPEC §6 « Dialogue d'activité à onglets (dialogue-activite, D-323) » point 5).
import { describe, expect, it } from 'vitest';
import { ongletACibler } from '../src/ongletsDialogue';

describe('ongletACibler', () => {
  it('DAW-1 : champ invalide dans « planification », onglet actif « general » → « planification »', () => {
    expect(ongletACibler('general', ['planification'])).toBe('planification');
  });

  it('DAW-2 : un champ invalide est dans l’onglet actif → null', () => {
    expect(ongletACibler('planification', ['planification', 'charge'])).toBeNull();
    expect(ongletACibler('charge', ['planification', 'charge'])).toBeNull();
  });

  it('DAW-3 : invalides dans l’ordre du formulaire « charge » puis « planification », actif « general » → « charge »', () => {
    expect(ongletACibler('general', ['charge', 'planification'])).toBe('charge');
  });

  it('DAW-4 : aucun champ invalide → null', () => {
    expect(ongletACibler('general', [])).toBeNull();
  });
});
