import { Trash2 } from 'lucide-react';
import { useId } from 'react';
import { NOMS_MOIS } from '../absences/grille';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Select } from '../components/Select';
import { t } from '../langue';
import { periodeVide, type SaisiePeriode } from '../profilConges';

const OPTIONS_MOIS = NOMS_MOIS.map((label, i) => ({
  value: String(i + 1).padStart(2, '0'),
  label,
}));
/** Plafond de l'API (D-496). */
const MAX_PERIODES = 12;

/** Groupe « Périodes de congés » du dialogue d'un calendrier (D-496, SPEC §4 « Profil de congés » point 7). */
export function PeriodesConges({
  valeur,
  onChange,
}: {
  valeur: SaisiePeriode[];
  onChange: (v: SaisiePeriode[]) => void;
}) {
  const idAide = useId();
  const modifier = (cle: number, champs: Partial<SaisiePeriode>) =>
    onChange(valeur.map((p) => (p.cle === cle ? { ...p, ...champs } : p)));
  const jour = (label: string, value: string, change: (v: string) => void) => (
    <Field
      className="w-20"
      label={label}
      type="number"
      required
      min={1}
      max={31}
      value={value}
      onChange={(e) => change(e.target.value)}
    />
  );
  const mois = (label: string, value: string, change: (v: string) => void) => (
    <Select
      className="w-32"
      label={label}
      options={OPTIONS_MOIS}
      value={value}
      onChange={(e) => change(e.target.value)}
    />
  );
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={idAide}>
      <legend className="mb-1 font-semibold text-texte-fort">{t('Périodes de congés')}</legend>
      <p id={idAide} className="text-petit text-texte-aide">
        {t(
          'Facultatif. Le forfait est placé d’abord sur ces périodes, chaque année ; le reste est réparti sur toute l’année.',
        )}
      </p>
      {valeur.map((p, i) => (
        <fieldset
          key={p.cle}
          className="flex flex-wrap items-end gap-2 rounded-ui border border-bordure bg-surface-alt p-3"
        >
          <legend className="sr-only">{t('Période {0}', i + 1)}</legend>
          {jour(t('Du, jour'), p.duJour, (duJour) => modifier(p.cle, { duJour }))}
          {mois(t('Du, mois'), p.duMois, (duMois) => modifier(p.cle, { duMois }))}
          {jour(t('Au, jour'), p.auJour, (auJour) => modifier(p.cle, { auJour }))}
          {mois(t('Au, mois'), p.auMois, (auMois) => modifier(p.cle, { auMois }))}
          <Field
            className="w-20"
            label={t('Jours')}
            type="number"
            required
            min={0.01}
            max={366}
            step={0.01}
            value={p.jours}
            onChange={(e) => modifier(p.cle, { jours: e.target.value })}
          />
          <BoutonIcone
            libelle={t('Retirer la période {0}', i + 1)}
            icone={Trash2}
            onClick={() => onChange(valeur.filter((x) => x.cle !== p.cle))}
          />
        </fieldset>
      ))}
      {valeur.length < MAX_PERIODES && (
        <div>
          <Button
            type="button"
            variante="secondaire"
            onClick={() => onChange([...valeur, periodeVide()])}
          >
            {t('Ajouter une période')}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
