import { useId, type InputHTMLAttributes } from 'react';

/** Case à cocher avec libellé associé. */
export function Case({
  label,
  className = '',
  id: idImpose,
  ...rest
}: { label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const idAuto = useId();
  // `id` imposé : clé de garde connue de l'appelant (D-324 (xii)), comme `Field`
  const id = idImpose ?? idAuto;
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <input id={id} type="checkbox" className="size-4 accent-accent" {...rest} />
      <label htmlFor={id} className="text-texte-fort">
        {label}
      </label>
    </div>
  );
}
