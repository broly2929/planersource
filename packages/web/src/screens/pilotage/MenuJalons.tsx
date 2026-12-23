import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_MATURITES } from '../../../../api/src/charge/sur-mesure';
import { api } from '../../api';
import { Button } from '../../components/Button';
import { t } from '../../langue';
import { ITEM } from './MenuColonnesPilotage';

const memeTexte = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function Coche({
  coche,
  inactif = false,
  onBasculer,
  children,
}: {
  coche: boolean;
  inactif?: boolean;
  onBasculer: () => void;
  children: ReactNode;
}) {
  return (
    <Menu.CheckboxItem
      checked={coche}
      disabled={inactif}
      onCheckedChange={onBasculer}
      onSelect={(e) => e.preventDefault()}
      className={`${ITEM} px-3`}
    >
      <span aria-hidden className="flex size-4 items-center justify-center">
        <Menu.ItemIndicator>
          <Check className="size-4 text-accent" />
        </Menu.ItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  );
}

/**
 * Jalons qui comptent dans un découpage par jalon ou par maturité (SPEC §12.8 point 14, D-510) : une case par maturité,
 * « Tous les jalons » sans choix. Menu non modal qui reste ouvert aux cochages (modèle « Colonnes »).
 */
export function MenuJalons({
  projet,
  choix,
  onChoix,
}: {
  projet: number | undefined;
  choix: readonly string[];
  onChoix: (choix: string[]) => void;
}) {
  const bouton = useRef<HTMLButtonElement | null>(null);
  const [lues, setLues] = useState<string[]>([]);
  const [echec, setEchec] = useState(false);
  useEffect(() => {
    let courant = true;
    setEchec(false);
    api<{ maturites: string[] }>(
      `/api/pilotage/sur-mesure/jalons${projet === undefined ? '' : `?projet=${projet}`}`,
    )
      .then((r) => courant && setLues(r.maturites))
      .catch(() => courant && setEchec(true));
    return () => {
      courant = false;
    };
  }, [projet]);
  // Un choix absent de la liste (autre projet, jalon renommé) reste visible, donc décochable.
  const proposees = [...lues, ...choix.filter((c) => !lues.some((m) => memeTexte(m, c)))];
  const n = choix.length;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild ref={bouton}>
        <Button variante="secondaire">
          {n === 0
            ? t('Jalons : tous')
            : n === 1
              ? t('Jalons : 1 choisi')
              : t('Jalons : {0} choisis', n)}
          <ChevronDown aria-hidden className="size-4" />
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
          className="z-50 max-h-[min(32rem,calc(100vh-8rem))] max-w-[min(32rem,calc(100vw-2rem))] min-w-56 overflow-auto rounded-ui border border-bordure bg-surface p-1 text-normal text-texte-fort shadow-ui"
        >
          <Coche coche={n === 0} onBasculer={() => onChoix([])}>
            {t('Tous les jalons')}
          </Coche>
          <Menu.Separator className="my-1 h-px bg-surface-forte" />
          {echec && (
            <p role="status" className="px-3 py-1 text-petit text-texte-aide">
              {t('Impossible de lire les jalons.')}
            </p>
          )}
          {proposees.map((m) => {
            const coche = choix.some((c) => memeTexte(c, m));
            return (
              <Coche
                key={m}
                coche={coche}
                inactif={!coche && n >= MAX_MATURITES}
                onBasculer={() =>
                  onChoix(coche ? choix.filter((c) => !memeTexte(c, m)) : [...choix, m])
                }
              >
                {m}
              </Coche>
            );
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
