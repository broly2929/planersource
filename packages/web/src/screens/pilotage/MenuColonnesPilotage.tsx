import { textesEcran, t } from '../../langue';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, ChevronUp, Columns3 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import {
  basculerColonne,
  colonnesProposees,
  deplacerColonne,
  peutDeplacer,
  type Affichage,
} from '../../../../api/src/charge/tableau';
import { libelleMenuColonne } from '../../plan-de-charge/periode';
import { useLibelles } from '../../libelles';

/** Entrée d'un menu à cases qui reste ouvert ; aussi celle du menu des jalons (`MenuJalons.tsx`). */
export const ITEM =
  'flex h-8 cursor-default items-center gap-2 rounded-ui whitespace-nowrap select-none focus-visible:outline-offset-[-2px] data-[highlighted]:bg-accent-bg data-[highlighted]:text-texte data-[disabled]:text-texte-desactive';

/**
 * Menu « Colonnes » du tableau de Pilotage (SPEC §12.7 point 8) : une case par colonne proposée, suivie de « Monter »
 * et « Descendre » ; « Rétablir l'affichage par défaut » en dernier. Menu déroulant non modal (modèle D-212 (4)),
 * qui reste ouvert aux cochages ; le focus revient au bouton à la fermeture (point 14).
 */
export function MenuColonnesPilotage({
  affichage,
  n = 12,
  finances,
  choix,
  onChoix,
  onRetablir,
}: {
  affichage: Affichage;
  /** Nombre de mois de la période (§12.7 point 34). */
  n?: number;
  finances: boolean;
  choix: string[];
  onChoix: (colonnes: string[]) => void;
  onRetablir: () => void;
}) {
  const bouton = useRef<HTMLButtonElement | null>(null);
  const actions = useRef(new Map<string, HTMLDivElement | null>());
  // Après « Monter » ou « Descendre » : le focus reste sur le bouton actionné s'il est encore actif, sinon il passe à
  // l'autre bouton de la même entrée (point 14).
  const [cible, setCible] = useState<{ id: string; sens: -1 | 1; choix: string[] } | null>(null);
  useEffect(() => {
    if (!cible) return;
    const actionne = peutDeplacer(cible.choix, cible.id, cible.sens);
    const sens = actionne ? cible.sens : ((cible.sens * -1) as -1 | 1);
    actions.current.get(`${cible.id}:${sens}`)?.focus();
    setCible(null);
  }, [cible]);

  const proposees = colonnesProposees(affichage, finances, useLibelles(), textesEcran());
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild ref={bouton}>
        <Button variante="secondaire">
          <Columns3 aria-hidden className="size-4" />
          {t('Colonnes')}
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            bouton.current?.focus();
          }}
          className="z-50 max-h-[min(32rem,calc(100vh-8rem))] min-w-64 overflow-y-auto rounded-ui border border-bordure bg-surface p-1 text-normal text-texte-fort shadow-ui"
        >
          {proposees.map((c) => {
            const coche = choix.includes(c.id);
            const libelle = libelleMenuColonne(c, n);
            return (
              <div key={c.id} role="group" className="flex items-center">
                <Menu.CheckboxItem
                  checked={coche}
                  onCheckedChange={() => onChoix(basculerColonne(choix, c.id))}
                  onSelect={(e) => e.preventDefault()}
                  className={`${ITEM} min-w-0 flex-1 px-3`}
                >
                  <span aria-hidden className="flex size-4 items-center justify-center">
                    <Menu.ItemIndicator>
                      <Check className="size-4 text-accent" />
                    </Menu.ItemIndicator>
                  </span>
                  {libelle}
                </Menu.CheckboxItem>
                {([-1, 1] as const).map((sens) => (
                  <Menu.Item
                    key={sens}
                    ref={(el) => {
                      actions.current.set(`${c.id}:${sens}`, el);
                    }}
                    disabled={!peutDeplacer(choix, c.id, sens)}
                    aria-label={`${sens === -1 ? t('Monter') : t('Descendre')} ${libelle}`}
                    onSelect={(e) => {
                      e.preventDefault();
                      const suite = deplacerColonne(choix, c.id, sens);
                      onChoix(suite);
                      setCible({ id: c.id, sens, choix: suite });
                    }}
                    className={`${ITEM} w-8 shrink-0 justify-center`}
                  >
                    {sens === -1 ? (
                      <ChevronUp aria-hidden className="size-4" />
                    ) : (
                      <ChevronDown aria-hidden className="size-4" />
                    )}
                  </Menu.Item>
                ))}
              </div>
            );
          })}
          <Menu.Separator className="my-1 h-px bg-surface-forte" />
          <Menu.Item onSelect={onRetablir} className={`${ITEM} pr-3 pl-9`}>
            {t("Rétablir l'affichage par défaut")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
