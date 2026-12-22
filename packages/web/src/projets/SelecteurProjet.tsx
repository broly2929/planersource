import { t } from '../langue';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { navigate, useSearch } from '../router';
import { PAS_INDENTATION, type ProjetArbre } from './arbre';
import { adresseAutreProjet, entreesSelecteur } from './selecteur';

const ITEM =
  'flex h-8 cursor-default items-center gap-2 rounded-ui pr-3 whitespace-nowrap select-none focus-visible:outline-offset-[-2px] data-[highlighted]:bg-accent-bg data-[highlighted]:text-texte';

type Liste =
  { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; projets: ProjetArbre[] };

/**
 * Titre de la fiche d'un projet en menu déroulant (selecteur-projet, D-437, SPEC §3 points 1 à 3) : le bouton porte le
 * nom du projet ; la liste (projets, ou modèles sur la fiche d'un modèle) est relue à chaque ouverture.
 */
export function SelecteurProjet({
  id,
  nom,
  estModele,
}: {
  id: number;
  nom: string;
  estModele: boolean;
}) {
  const recherche = useSearch();
  const [liste, setListe] = useState<Liste | null>(null);
  // Relue à chaque ouverture (D-437 (3)) : la liste déjà lue reste affichée pendant la relecture.
  const charger = () => {
    if (liste?.statut !== 'ok') setListe({ statut: 'chargement' });
    api<ProjetArbre[]>(estModele ? '/api/modeles' : '/api/projets')
      .then((projets) => setListe({ statut: 'ok', projets }))
      .catch(() => setListe((l) => (l?.statut === 'ok' ? l : { statut: 'erreur' })));
  };
  const entrees = liste?.statut === 'ok' ? entreesSelecteur(liste.projets, id) : [];

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(ouvert) => {
        if (ouvert) charger();
      }}
    >
      <Menu.Trigger
        title={t('Changer de projet')}
        className="-mx-1 inline-flex max-w-full items-center gap-1 rounded-ui px-1 hover:underline"
      >
        {nom}
        <ChevronDown aria-hidden className="size-5 shrink-0 text-texte-aide" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          className="z-50 max-h-[min(32rem,calc(100vh-8rem))] min-w-64 overflow-y-auto rounded-ui border border-bordure bg-surface p-1 text-normal font-normal text-texte-fort shadow-ui"
        >
          {liste?.statut === 'chargement' && (
            <p className="px-3 py-1 text-texte-second">{t('Chargement…')}</p>
          )}
          {liste?.statut === 'erreur' && (
            <p className="px-3 py-1 text-danger">{t('Impossible de charger les projets.')}</p>
          )}
          <Menu.RadioGroup
            value={String(id)}
            onValueChange={(valeur) => {
              if (Number(valeur) !== id) navigate(adresseAutreProjet(Number(valeur), recherche));
            }}
          >
            {entrees.map((e) => (
              <Menu.RadioItem
                key={e.id}
                value={String(e.id)}
                className={ITEM}
                style={{
                  paddingLeft: `calc(var(--spacing) * ${3 + PAS_INDENTATION * e.profondeur})`,
                }}
              >
                <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
                  <Menu.ItemIndicator>
                    <Check className="size-4 text-accent" />
                  </Menu.ItemIndicator>
                </span>
                {e.libelle}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
