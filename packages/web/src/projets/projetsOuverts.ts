import { t } from '../langue';
import type { OptionListe } from '../saisieActivites';

export interface ProjetListe {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  clos?: boolean;
  peut_ecrire?: boolean;
}

/** Libellé d'un projet dans une liste de choix. */
export const libelleProjet = (p: { code: string; nom: string }) => `${p.code} — ${p.nom}`;

const option = (p: ProjetListe): OptionListe => ({ value: String(p.id), label: libelleProjet(p) });

const parCode = (liste: ProjetListe[]) => [...liste].sort((a, b) => a.code.localeCompare(b.code));

/** Projet courant, et autres projets hors clos et hors sous-projets d'un projet clos ; courant modèle ou clos : lui seul. */
function ouverts(courantId: number, projets: ProjetListe[], modeles: ProjetListe[]) {
  const parId = new Map(projets.map((p) => [p.id, p]));
  const sousClos = (p: ProjetListe): boolean => {
    for (
      let c: ProjetListe | undefined = p;
      c;
      c = c.parent_id ? parId.get(c.parent_id) : undefined
    ) {
      if (c.clos) return true;
    }
    return false;
  };
  const courant = parId.get(courantId) ?? modeles.find((m) => m.id === courantId);
  const seul = !courant || !parId.has(courantId) || sousClos(courant);
  return {
    courant,
    autres: seul ? [] : projets.filter((p) => p.id !== courantId && !sousClos(p)),
  };
}

const courantInconnu = (id: number): OptionListe[] => [
  { value: String(id), label: t('Projet courant') },
];

/** Liste « Projet » d'une dépendance (SPEC §6 « Saisie des activités » 2) : projets lisibles, courant compris, par code. */
export function projetsDependance(
  courantId: number,
  projets: ProjetListe[],
  modeles: ProjetListe[],
): OptionListe[] {
  const { courant, autres } = ouverts(courantId, projets, modeles);
  return courant ? parCode([courant, ...autres]).map(option) : courantInconnu(courantId);
}

/** Liste « Projet » du dialogue « Déplacer » (D-503 point 9) : le courant, puis ceux où l'utilisateur écrit, par code. */
export function projetsDestination(
  courantId: number,
  projets: ProjetListe[],
  modeles: ProjetListe[],
): OptionListe[] {
  const { courant, autres } = ouverts(courantId, projets, modeles);
  if (!courant) return courantInconnu(courantId);
  return [courant, ...parCode(autres.filter((p) => p.peut_ecrire))].map(option);
}
