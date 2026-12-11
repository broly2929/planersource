import { useId } from 'react';
import { Case } from '../../components/Case';
import { AIDE_IMPUTATION_AUTO, CASE_IMPUTATION_AUTO } from '../../chargeTaux';

/**
 * Case « Imputation automatique » des dialogues d'assignation (D-418, SPEC §4 point 41) : affichée par l'appelant avec
 * la case « Charge depuis le taux », activable seulement quand celle-ci est cochée ; aide reliée par
 * `aria-describedby`.
 */
export function CaseImputationAuto({
  coche,
  active,
  onChange,
}: {
  coche: boolean;
  /** « Charge depuis le taux » cochée */
  active: boolean;
  onChange: (coche: boolean) => void;
}) {
  const aide = useId();
  return (
    <div
      className="flex flex-col gap-1"
      title={active ? undefined : 'Cochez d’abord « Charge depuis le taux ».'}
    >
      <Case
        label={CASE_IMPUTATION_AUTO}
        checked={coche && active}
        disabled={!active}
        aria-describedby={aide}
        onChange={(e) => onChange(e.target.checked)}
      />
      <p id={aide} className="ml-6 text-petit text-texte-aide">
        {AIDE_IMPUTATION_AUTO}
      </p>
    </div>
  );
}
