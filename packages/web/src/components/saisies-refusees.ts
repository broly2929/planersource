/**
 * Vrai si une case du conteneur est refusée ; elle reçoit alors le focus et son message. Pour un bloc d'ajout placé dans
 * un formulaire englobant, dont le bouton n'envoie rien : la validation du navigateur ne s'y exerce pas (D-473).
 */
export function saisieRefusee(conteneur: HTMLElement | null): boolean {
  const refusee = Array.from(conteneur?.querySelectorAll('input') ?? []).find(
    (c) => !c.checkValidity(),
  );
  refusee?.reportValidity();
  return refusee !== undefined;
}
