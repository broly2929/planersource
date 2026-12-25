import { ErreurServiceOccupe } from './db/erreurs.js';

/** Demandes qui attendent leur tour au plus, par file (SEC-202, D-528) : au-delà, 503. */
export const ATTENTE_MAX = 20;

/**
 * Exécute au plus `places` tâches à la fois ; les suivantes attendent leur tour, dans l'ordre d'arrivée (D-520), au plus
 * `attenteMax`. `partie` : le demandeur n'attend plus la réponse ; sa tâche n'est pas exécutée quand son tour vient.
 */
export function creerFileAttente(
  places: number,
  attenteMax = ATTENTE_MAX,
): <T>(tache: () => Promise<T>, partie?: () => boolean) => Promise<T> {
  let libres = places;
  const attente: (() => void)[] = [];
  return async (tache, partie = () => false) => {
    if (libres > 0) libres -= 1;
    else if (attente.length >= attenteMax) throw new ErreurServiceOccupe();
    else await new Promise<void>((entrer) => attente.push(entrer));
    try {
      if (partie()) throw new ErreurServiceOccupe();
      return await tache();
    } finally {
      // la place passe directement au suivant
      const suivant = attente.shift();
      if (suivant) suivant();
      else libres += 1;
    }
  };
}
