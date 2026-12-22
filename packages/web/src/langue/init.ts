import { definirLangue, dictionnaireInjoignable, lireLangue, stockagePoste } from './index';

/**
 * Pose la langue de l'écran (SPEC §8 point 12 d), avant le chargement des écrans (`main.tsx`). En français, le
 * dictionnaire anglais n'est pas demandé. Dictionnaire injoignable : l'écran reste en français.
 */
export async function preparerLangue(): Promise<void> {
  if (lireLangue(stockagePoste()) !== 'en') return;
  try {
    const { en } = await import('./en');
    definirLangue('en', en);
    document.documentElement.lang = 'en';
  } catch {
    dictionnaireInjoignable();
  }
}
