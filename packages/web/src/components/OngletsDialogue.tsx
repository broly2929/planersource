import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ongletACibler } from '../ongletsDialogue';
import { ONGLET } from '../screens/projet/commun';

export interface OngletDialogue {
  valeur: string;
  titre: string;
  contenu: ReactNode;
}

/**
 * Onglets d'un dialogue-formulaire (D-323), réutilisables : un résumé toujours visible au-dessus de la liste
 * d'onglets, puis les panneaux. Tous les panneaux restent montés dans le formulaire (un seul « Enregistrer », la garde
 * de fermeture D-188 voit tous les champs) ; les panneaux non affichés sont invisibles et se superposent dans la même
 * cellule : le dialogue garde la hauteur du plus haut (pas de saut entre onglets), bornée à `max-h-96` : au-delà, le
 * panneau défile en interne (le `p-1` compensé par `-m-1` laisse voir le contour de focus des champs au bord).
 *
 * Envoi bloqué par un champ invalide d'un onglet non affiché : l'onglet qui le porte s'ouvre et le champ reçoit le
 * focus (`ongletACibler`).
 */
export function OngletsDialogue({
  libelle,
  onglets,
  resume,
  ongletInitial,
  champInitial,
}: {
  /** Nom accessible de la liste d'onglets. */
  libelle: string;
  onglets: OngletDialogue[];
  /** Résumé en lecture seule, toujours visible, au-dessus des onglets. */
  resume?: ReactNode;
  /** Onglet affiché à l'ouverture (D-426) ; le premier par défaut. */
  ongletInitial?: string;
  /** `id` du champ qui reçoit le focus à l'ouverture, dans `ongletInitial` (D-426). */
  champInitial?: string;
}) {
  const [actif, setActif] = useState(
    onglets.some((o) => o.valeur === ongletInitial) ? ongletInitial! : (onglets[0]?.valeur ?? ''),
  );
  const racine = useRef<HTMLDivElement>(null);
  const actifCourant = useRef(actif);
  actifCourant.current = actif;
  /** Champ à focaliser une fois son onglet affiché. */
  const aFocaliser = useRef<string | null>(champInitial ?? null);
  /** Vrai pendant notre propre `reportValidity` : ses événements `invalid` sont ignorés. */
  const enCours = useRef(false);

  const focaliser = (champ: HTMLElement) => {
    enCours.current = true;
    champ.focus();
    if (champ instanceof HTMLInputElement || champ instanceof HTMLSelectElement) {
      champ.reportValidity();
    }
    enCours.current = false;
  };

  useEffect(() => {
    const formulaire = racine.current?.closest('form');
    if (!formulaire) return;
    let invalides: HTMLElement[] = [];
    const ongletDe = (c: HTMLElement) =>
      c.closest<HTMLElement>('[data-onglet]')?.dataset.onglet ?? '';
    const surInvalide = (e: Event) => {
      if (enCours.current) return;
      invalides.push(e.target as HTMLElement);
      if (invalides.length > 1) return;
      // tous les événements d'un même envoi sont partis à la fin de ce tour
      setTimeout(() => {
        const liste = invalides;
        invalides = [];
        const cible =
          ongletACibler(actifCourant.current, liste.map(ongletDe)) ?? actifCourant.current;
        const premier = liste.find((c) => ongletDe(c) === cible);
        if (!premier) return;
        if (cible === actifCourant.current) focaliser(premier);
        else {
          aFocaliser.current = premier.id;
          setActif(cible);
        }
      }, 0);
    };
    formulaire.addEventListener('invalid', surInvalide, true);
    return () => formulaire.removeEventListener('invalid', surInvalide, true);
    // `focaliser` ne lit que des références : aucune dépendance
  }, []);

  // Après l'ouverture de l'onglet visé : le champ invalide reçoit le focus.
  useEffect(() => {
    const id = aFocaliser.current;
    if (id === null) return;
    aFocaliser.current = null;
    const champ = racine.current?.querySelector<HTMLElement>(
      `[data-onglet="${actif}"] [id="${CSS.escape(id)}"]`,
    );
    if (champ) focaliser(champ);
  }, [actif]);

  return (
    <div ref={racine} className="flex flex-col gap-4">
      {resume}
      <Tabs.Root value={actif} onValueChange={setActif} className="flex flex-col gap-4">
        <Tabs.List aria-label={libelle} className="flex gap-2 border-b border-bordure">
          {onglets.map((o) => (
            <Tabs.Trigger key={o.valeur} value={o.valeur} className={ONGLET}>
              {o.titre}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="grid">
          {onglets.map((o) => (
            <Tabs.Content
              key={o.valeur}
              value={o.valeur}
              forceMount
              hidden={false}
              data-onglet={o.valeur}
              className="col-start-1 row-start-1 -m-1 flex max-h-96 flex-col gap-4 overflow-y-auto p-1 data-[state=inactive]:invisible"
            >
              {o.contenu}
            </Tabs.Content>
          ))}
        </div>
      </Tabs.Root>
    </div>
  );
}
