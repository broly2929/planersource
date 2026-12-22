import { nomUtilisateur, t } from '../langue';
import { Fragment } from 'react';
import type { AssignationGantt } from './GanttSvg';
import { formaterNombre } from './libelles';

/**
 * Colonne « Ressources » (D-238) : une entrée par assignation, séparées par « , » ; initiales de la ressource,
 * ou son nom sans initiales ; infobulle « <nom> — <charge> j ». Avec `modifier`, chaque entrée est un bouton
 * (apparence de lien) ; sans, un texte avec infobulle.
 */
export function CelluleRessources({
  assignations,
  nomActivite,
  modifier,
}: {
  assignations: AssignationGantt[] | undefined;
  nomActivite: string;
  modifier: ((a: AssignationGantt) => void) | null;
}) {
  if (!assignations || assignations.length === 0) return null;
  return (
    <>
      {assignations.map((a, i) => {
        const nom = nomUtilisateur(a.nom);
        const texte = a.initiales ?? nom;
        const titre = t('{0} — {1} j', nom, formaterNombre(a.charge_assignee));
        return (
          <Fragment key={a.id}>
            {i > 0 && ', '}
            {modifier ? (
              <button
                type="button"
                title={titre}
                onClick={() => modifier(a)}
                className="cursor-pointer text-left text-accent underline focus-visible:rounded-ui"
                aria-label={t("Modifier l'assignation de {0} à {1}", nom, nomActivite)}
              >
                {texte}
              </button>
            ) : (
              <span title={titre}>{texte}</span>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
