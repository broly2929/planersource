import { useId } from 'react';
import { Field } from './Field';
import { useLibelles } from '../libelles';

/** Champ « OTP » (D-225, SPEC §12.2 point 7) : 50 caractères au plus ; aide de la valeur héritée, s'il y en a une. */
export function ChampOtp({
  valeur,
  onChange,
  aide,
}: {
  valeur: string;
  onChange: (valeur: string) => void;
  aide: string | null;
}) {
  const idAide = useId();
  const libelles = useLibelles();
  return (
    <div className="flex flex-col gap-1">
      <Field
        label={libelles.code_imputation}
        maxLength={50}
        autoComplete="off"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        {...(aide ? { 'aria-describedby': idAide } : {})}
      />
      {aide && (
        <p id={idAide} className="text-petit text-texte-aide">
          {aide}
        </p>
      )}
    </div>
  );
}
