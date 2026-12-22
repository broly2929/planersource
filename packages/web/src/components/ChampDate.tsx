import { CalendarDays } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { t } from '../langue';
import {
  completer,
  formaterFrappe,
  lireSaisie,
  messageSaisie,
  texteDeValeur,
  type TypeDate,
} from '../saisieDate';
import { Field } from './Field';

/** Champ natif porteur du calendrier du navigateur ; ignoré par la garde des dialogues (`champsDe`). */
function creerSelecteur(type: TypeDate): HTMLInputElement {
  const natif = document.createElement('input');
  natif.type = type;
  natif.tabIndex = -1;
  natif.dataset.selecteur = '';
  natif.setAttribute('form', ''); // hors du formulaire : ses bornes ne bloquent jamais l'envoi
  natif.setAttribute('aria-hidden', 'true');
  natif.className = 'pointer-events-none absolute inset-0 opacity-0';
  return natif;
}

/** Firefox et Safari n'ont pas de sélecteur de mois : `type="month"` y est un champ de texte, sans bouton alors. */
const selecteurDisponible = (type: TypeDate): boolean =>
  type === 'date' || creerSelecteur(type).type === type;

/**
 * Champ de date ou de mois au format AAAA/MM/JJ ou AAAA/MM (SPEC §8 point 13 c, D-473). `value` et `onChange` parlent
 * AAAA-MM-JJ ou AAAA-MM ; un texte incomplet ou impossible vaut vide, est signalé à la sortie de la case et bloque
 * l'envoi du formulaire.
 */
export function ChampDate({
  type = 'date',
  value,
  onChange,
  onBlur,
  min,
  max,
  erreur,
  ...rest
}: Omit<ComponentProps<typeof Field>, 'type' | 'value' | 'onChange' | 'min' | 'max' | 'bouton'> & {
  type?: TypeDate;
  value: string;
  onChange: (valeur: string) => void;
  min?: string;
  max?: string;
}) {
  const [texte, setTexte] = useState(() => texteDeValeur(value, type));
  const [valeurVue, setValeurVue] = useState(value);
  const [quittee, setQuittee] = useState(false);
  const champ = useRef<HTMLInputElement>(null);

  // Valeur changée par le parent (remise à zéro, bouton « Mois suivant ») : la case suit.
  if (value !== valeurVue) {
    setValeurVue(value);
    if (lireSaisie(texte, type) !== value) setTexte(texteDeValeur(value, type));
  }

  const message = messageSaisie(texte, type, min, max);
  useEffect(() => champ.current?.setCustomValidity(message), [message]);

  const saisir = (brut: string) => {
    const suivant = formaterFrappe(brut, type);
    setTexte(suivant);
    setQuittee(false);
    const lue = lireSaisie(suivant, type);
    if (lue !== value) onChange(lue);
  };

  // Le calendrier ouvert survit aux rendus : il lit toujours la dernière version de `saisir`.
  const saisirCourant = useRef(saisir);
  useEffect(() => {
    saisirCourant.current = saisir;
  });

  const quitter = (e: FocusEvent<HTMLInputElement>) => {
    const complet = completer(texte, type);
    if (complet !== texte) saisir(complet);
    // Le parent a gardé sa valeur malgré une saisie incomplète (filtre) : la case y revient.
    else if (value !== '' && lireSaisie(texte, type) !== value)
      setTexte(texteDeValeur(value, type));
    setQuittee(true);
    onBlur?.(e);
  };

  const ouvrir = () => {
    const boite = champ.current?.parentElement;
    if (!boite || champ.current?.disabled) return;
    boite.querySelector('[data-selecteur]')?.remove();
    const natif = creerSelecteur(type);
    natif.value = value;
    if (min) natif.min = min;
    if (max) natif.max = max;
    natif.addEventListener('change', () => {
      saisirCourant.current(natif.value);
      if (natif.value === '') champ.current?.focus(); // « Effacer »
    });
    boite.append(natif);
    try {
      natif.showPicker();
    } catch {
      champ.current?.focus(); // calendrier refusé par le navigateur : la saisie au clavier reste
    }
  };

  const auClavier = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') saisir(completer(texte, type));
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      ouvrir();
    }
  };

  const signale = erreur ?? (quittee && message !== '' ? message : undefined);
  return (
    <Field
      {...rest}
      ref={champ}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      size={10}
      placeholder={type === 'date' ? t('AAAA/MM/JJ') : t('AAAA/MM')}
      value={texte}
      onChange={(e) => saisir(e.target.value)}
      onBlur={quitter}
      onInvalid={() => setQuittee(true)}
      onKeyDown={auClavier}
      {...(signale !== undefined ? { erreur: signale } : {})}
      {...(selecteurDisponible(type)
        ? {
            bouton: (
              <button
                type="button"
                tabIndex={-1}
                disabled={rest.disabled}
                title={t('Ouvrir le sélecteur')}
                aria-label={t('Ouvrir le sélecteur')}
                onClick={ouvrir}
                className="absolute inset-y-0 right-0 z-10 flex w-8 items-center justify-center text-texte-aide hover:text-texte disabled:opacity-50"
              >
                <CalendarDays aria-hidden className="size-4" />
              </button>
            ),
          }
        : {})}
    />
  );
}
