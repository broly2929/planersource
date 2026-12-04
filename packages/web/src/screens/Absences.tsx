import { GrilleAbsences } from './GrilleAbsences';

/**
 * Onglet « Absences » (SPEC §4 « Absences et charge depuis le taux », points 10 et 25 ; D-280, D-342) : la grille
 * mensuelle pour tous les rôles ; le rôle ressource la voit réduite à sa seule ligne (l'API ne renvoie que la sienne).
 */
export function Absences() {
  return <GrilleAbsences />;
}
