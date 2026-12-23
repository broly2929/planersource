import { langueCourante, t, type Langue } from '../langue';

/** Nom de chaque langue dans sa propre langue : jamais traduit. */
export const NOMS_LANGUES: readonly { valeur: Langue; court: string; nom: string }[] = [
  { valeur: 'fr', court: 'FR', nom: 'Français' },
  { valeur: 'en', court: 'EN', nom: 'English' },
];

/**
 * Commande de la langue (SPEC §8 « Paramètres » point 12 d, D-470) : deux boutons sous la commande du mode d'affichage dans
 * le menu « Préférences » de la barre latérale (D-500). Même forme que `CommandeMode`.
 */
export function CommandeLangue({ onChoisir }: { onChoisir: (langue: Langue) => void }) {
  const courante = langueCourante();
  return (
    <div
      role="group"
      aria-label={t('Langue')}
      className="flex overflow-hidden rounded-ui border border-bordure-forte"
    >
      {NOMS_LANGUES.map(({ valeur, court, nom }) => {
        const actif = courante === valeur;
        return (
          <button
            key={valeur}
            type="button"
            lang={valeur}
            title={nom}
            aria-label={nom}
            aria-pressed={actif}
            onClick={() => onChoisir(valeur)}
            className={`flex h-7 flex-1 items-center justify-center text-petit focus-visible:outline-offset-[-2px] ${
              actif
                ? 'bg-accent text-texte-inverse'
                : 'bg-surface text-texte hover:bg-surface-entete'
            }`}
          >
            {court}
          </button>
        );
      })}
    </div>
  );
}
