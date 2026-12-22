import { useId, type ComponentProps, type ReactNode } from 'react';

export function Field({
  label,
  erreur,
  aide,
  className = '',
  id: idImpose,
  bouton,
  'aria-describedby': autreAide,
  'aria-invalid': invalide,
  ...rest
}: {
  label: string;
  erreur?: string;
  aide?: string;
  bouton?: ReactNode;
} & ComponentProps<'input'>) {
  const idAuto = useId();
  // `id` imposé : champ qui disparaît et revient (champs selon le mode, D-220) garde la même clé de garde (D-188).
  const id = idImpose ?? idAuto;
  const decrit = [autreAide, aide ? `${id}-aide` : null, erreur ? `${id}-erreur` : null]
    .filter(Boolean)
    .join(' ');
  const champ = (
    <input
      id={id}
      aria-invalid={erreur ? true : invalide}
      aria-describedby={decrit || undefined}
      className={`h-8 rounded-ui border border-bordure-forte bg-surface px-2 text-texte aria-invalid:border-danger${bouton ? ' min-w-0 flex-1 pr-8' : ''}`}
      {...rest}
    />
  );
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="font-semibold text-texte-fort">
        {label}
      </label>
      {bouton ? (
        <div className="relative flex">
          {champ}
          {bouton}
        </div>
      ) : (
        champ
      )}
      {aide && (
        <p id={`${id}-aide`} className="text-petit text-texte-aide">
          {aide}
        </p>
      )}
      {erreur && (
        <p id={`${id}-erreur`} className="text-petit text-danger">
          {erreur}
        </p>
      )}
    </div>
  );
}
