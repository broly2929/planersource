import { useId } from 'react';
import { Case } from '../../components/Case';
import {
  AIDE_IMPUTATION_AUTO,
  AIDE_TAUX_FIXE,
  AIDE_TEMPS_RESTANT,
  CASE_IMPUTATION_AUTO,
  GROUPE_MODE_AUTO,
  RADIO_TAUX_FIXE,
  RADIO_TEMPS_RESTANT,
  type ModeAuto,
} from '../../chargeTaux';

/**
 * Case « Imputation automatique » des dialogues d'assignation (D-418, SPEC §4 point 41) : affichée par l'appelant avec
 * la case « Charge depuis le taux », cochable seule (D-424) ;
 * aide reliée par `aria-describedby`. Cochée : radios « Taux fixe » et « Temps restant » (D-423 point 52).
 */
export function CaseImputationAuto({
  coche,
  onChange,
  mode,
  onMode,
}: {
  coche: boolean;
  onChange: (coche: boolean) => void;
  mode: ModeAuto;
  onMode: (mode: ModeAuto) => void;
}) {
  const aide = useId();
  const groupe = useId();
  const options: { valeur: ModeAuto; libelle: string; aide: string }[] = [
    { valeur: 'taux', libelle: RADIO_TAUX_FIXE, aide: AIDE_TAUX_FIXE },
    { valeur: 'reste', libelle: RADIO_TEMPS_RESTANT, aide: AIDE_TEMPS_RESTANT },
  ];
  return (
    <div className="flex flex-col gap-1">
      <Case
        label={CASE_IMPUTATION_AUTO}
        checked={coche}
        aria-describedby={aide}
        onChange={(e) => onChange(e.target.checked)}
      />
      <p id={aide} className="ml-6 text-petit text-texte-aide">
        {/* D-423 : en « Temps restant », l'aide du taux fixe se contredirait ; l'aide du radio suffit */}
        {coche && mode === 'reste' ? AIDE_TEMPS_RESTANT : AIDE_IMPUTATION_AUTO}
      </p>
      {coche && (
        <fieldset className="ml-6 flex flex-col gap-1">
          <legend className="mb-1 font-semibold text-texte-fort">{GROUPE_MODE_AUTO}</legend>
          {options.map((o) => (
            <div key={o.valeur} className="flex flex-col">
              <label className="flex items-center gap-2 text-texte-fort">
                <input
                  type="radio"
                  name={groupe}
                  value={o.valeur}
                  checked={mode === o.valeur}
                  aria-describedby={`${groupe}-${o.valeur}`}
                  onChange={() => onMode(o.valeur)}
                  className="size-4 accent-accent"
                />
                {o.libelle}
              </label>
              <p id={`${groupe}-${o.valeur}`} className="ml-6 text-petit text-texte-aide">
                {o.aide}
              </p>
            </div>
          ))}
        </fieldset>
      )}
    </div>
  );
}
