/** « Rétablir l'organisation par défaut » (D-405, SPEC §8 point 3) : état lu et appels, sans composant. */
export interface EtatOrganisation {
  nom_organisation: string | null;
  logo: { clair: string | null; sombre: string | null };
}

type Appel = (chemin: string, options: { method: string; body?: unknown }) => Promise<unknown>;

/** Vrai s'il y a un nom posé ou un logo envoyé (sinon rien à rétablir). */
export const organisationARetablir = (e: EtatOrganisation): boolean =>
  e.nom_organisation !== null || e.logo.clair !== null || e.logo.sombre !== null;

/**
 * Logo d'abord (retire les deux variantes), nom ensuite (null l'efface) ; chaque appel seulement s'il y a quelque
 * chose à rétablir. Le premier échec interrompt la suite et remonte.
 */
export async function retablirOrganisation(appel: Appel, e: EtatOrganisation): Promise<void> {
  if (e.logo.clair !== null || e.logo.sombre !== null) {
    await appel('/api/parametres/logo', { method: 'DELETE' });
  }
  if (e.nom_organisation !== null) {
    await appel('/api/parametres', { method: 'PATCH', body: { nom_organisation: null } });
  }
}
