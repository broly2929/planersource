import { ChevronDown } from 'lucide-react';
import { useId, type SelectHTMLAttributes } from 'react';

/** Liste déroulante native (accessible au clavier et aux lecteurs d'écran). */
export function Select({
  label,
  options,
  groupes = [],
  className = '',
  ...rest
}: {
  label: string;
  options: { value: string; label: string; disabled?: boolean; title?: string }[];
  /** Options groupées sous un titre, après `options`. */
  groupes?: { label: string; options: { value: string; label: string }[] }[];
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="font-semibold text-texte-fort">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          className="h-8 w-full appearance-none rounded-ui border border-bordure-forte bg-surface pr-8 pl-2 text-texte"
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled} title={o.title}>
              {o.label}
            </option>
          ))}
          {groupes.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-2 right-2 size-4 text-texte-aide"
        />
      </div>
    </div>
  );
}
