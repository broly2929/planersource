// Lot langue-1 (D-470 ; SPEC §8 « Paramètres (param, D-374) » point 12) : LNGW-1 à LNGW-4 ; LNGW-13 et LNGW-16 (langue-3, D-472).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afficherEn,
  CLE_LANGUE,
  definirLangue,
  dictionnaireInjoignable,
  langueEffective,
  lireLangue,
  memoriserLangue,
  nombreAffiche,
  suivreLangue,
  t,
} from '../src/langue';

const stockage = (valeur: string | null = null) => {
  let v = valeur;
  return {
    getItem: (cle: string) => (cle === CLE_LANGUE ? v : null),
    setItem: (_: string, n: string) => {
      v = n;
    },
  };
};
const enPanne = {
  getItem: (): string | null => {
    throw new Error('refusé');
  },
  setItem: (): void => {
    throw new Error('refusé');
  },
};

afterEach(() => {
  definirLangue('fr', null);
  vi.unstubAllGlobals();
});

describe('Langue de l’écran (SPEC §8 point 12)', () => {
  it('LNGW-1 : français : le texte source est rendu tel quel, valeurs insérées, contexte retiré', () => {
    expect(t('Enregistrer')).toBe('Enregistrer');
    expect(t('Supprimer {0} ?', 'Étude')).toBe('Supprimer Étude ?');
    expect(t('M|mardi')).toBe('M');
    expect(nombreAffiche(2.5)).toBe('2,5');
  });

  it('LNGW-2 : anglais : traduction du dictionnaire, valeurs insérées, point décimal', async () => {
    const { en } = await import('../src/langue/en');
    definirLangue('en', en);
    expect(t('Enregistrer')).toBe('Save');
    expect(t('Supprimer {0} ?', 'Étude $& {1}')).toBe('Delete Étude $& {1}?');
    expect(t('M|mardi')).toBe('T');
    expect(nombreAffiche(2.5)).toBe('2.5');
  });

  it('LNGW-3 : langue effective : celle du compte, sinon celle de l’instance', () => {
    expect(langueEffective('en', 'fr')).toBe('en');
    expect(langueEffective('fr', 'en')).toBe('fr');
    expect(langueEffective(null, 'en')).toBe('en');
    expect(langueEffective(null, 'fr')).toBe('fr');
  });

  it('LNGW-4 : mémoire du poste : valeur lue, absente ou inconnue = null, panne sans erreur ni confirmation', () => {
    expect(lireLangue(stockage('en'))).toBe('en');
    expect(lireLangue(stockage('de'))).toBeNull();
    expect(lireLangue(stockage())).toBeNull();
    expect(lireLangue(enPanne)).toBeNull();
    const s = stockage();
    expect(memoriserLangue(s, 'en')).toBe(true);
    expect(lireLangue(s)).toBe('en');
    // Écriture refusée : faux, l'écran ne se recharge pas (jamais de rechargement en boucle).
    expect(memoriserLangue(enPanne, 'en')).toBe(false);
  });

  it('LNGW-13 : dictionnaire injoignable : la synchronisation ne recharge plus la page en boucle', () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { localStorage: stockage('en'), location: { reload } });
    suivreLangue('en');
    expect(reload).toHaveBeenCalledTimes(1);
    dictionnaireInjoignable();
    suivreLangue('en');
    expect(reload).toHaveBeenCalledTimes(1);
    // Un choix de la personne retente le chargement.
    afficherEn('en');
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('LNGW-16 : choisir le français quand l’écran y est déjà remplace l’anglais gardé sur le poste, sans recharger', () => {
    const reload = vi.fn();
    const localStorage = stockage('en');
    vi.stubGlobal('window', { localStorage, location: { reload } });
    afficherEn('fr');
    expect(lireLangue(localStorage)).toBe('fr');
    expect(reload).not.toHaveBeenCalled();
    // Poste sans langue gardée : rien n'est écrit, il suit toujours l'instance.
    const vierge = stockage();
    vi.stubGlobal('window', { localStorage: vierge, location: { reload } });
    afficherEn('fr');
    expect(lireLangue(vierge)).toBeNull();
  });
});
