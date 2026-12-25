import { t } from '../langue';
import { Field } from './Field';

/** Code d'un projet créé (SPEC §11.1 bis, D-524) : vide, il n'est pas envoyé et le serveur le tire du nom. */
export const codeSaisi = (code: string): { code?: string } =>
  code.trim() === '' ? {} : { code: code.trim() };

export function ChampCodeFacultatif({
  valeur,
  onChange,
}: {
  valeur: string;
  onChange: (code: string) => void;
}) {
  return (
    <Field
      label={t('Code')}
      aide={t('Facultatif : sans code, il est tiré du nom.')}
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
