import { CLES_LIBELLES, LIBELLES_DEFAUT, type Libelles } from '@planersource/engine';
import { en } from './en.js';
import type { Langue } from './index.js';
import { remplacer, TEXTES_FR, type CleServeur, type Textes } from './textes.js';

const TEXTES_EN: Textes = {
  langue: 'en',
  t: (cle, ...valeurs) => remplacer(en[cle], valeurs),
};

export const textesDe = (langue: Langue): Textes => (langue === 'en' ? TEXTES_EN : TEXTES_FR);

/** Textes d'une requête, dans la langue effective (SPEC §8 point 12 b) : celle du compte, sinon celle de l'instance. */
export const textesRequete = (
  user: { langue: Langue | null },
  parametres: { langue: Langue },
): Textes => textesDe(user.langue ?? parametres.langue);

/** Libellés renommables : un libellé laissé à son défaut est traduit, un libellé choisi est repris tel quel. */
export function libellesDans(textes: Textes, libelles: Libelles): Libelles {
  if (textes.langue === 'fr') return libelles;
  const traduits = { ...libelles };
  for (const cle of CLES_LIBELLES) {
    if (libelles[cle] === LIBELLES_DEFAUT[cle]) {
      traduits[cle] = textes.t(LIBELLES_DEFAUT[cle] as CleServeur);
    }
  }
  return traduits;
}
