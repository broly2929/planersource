import { ApiError } from './api';
import { t } from './langue';

/** Texte d'une écriture sur un élément passé entre-temps dans un autre projet (D-503 point 9). */
export const TEXTE_DEPLACE = t('Cet élément a été déplacé entre-temps : rechargez la page.');

/** Refus 409 « Élément déplacé entre-temps » de l'API (D-503 point 2). */
export const deplaceEntreTemps = (err: unknown): boolean =>
  err instanceof ApiError && err.status === 409 && err.erreur === 'Élément déplacé entre-temps';
