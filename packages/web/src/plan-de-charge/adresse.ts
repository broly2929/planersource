// Adresse du tableau de Pilotage (SPEC §12.7 points 9 et 10, D-339). Aucune dépendance au DOM.
import { libelleDerive, LIBELLES_DEFAUT, type Libelles } from '@planersource/engine';
import type { Affichage, Regroupement } from '../../../api/src/charge/tableau';
import { parametresPlan, type FiltreEquipe } from './logique';
import { lirePeriode } from './periode';

export type OngletTableau = 'charge' | 'ecarts' | 'arretes';

export interface ParametresPilotage {
  onglet: OngletTableau;
  debut: string;
  /** Fin de la période (§12.7 point 33) : absent pour 12 mois. */
  fin?: string | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  /** Arrêté de l'onglet « Arrêtés » (entier > 0) ; null : l'écran choisit le plus récent. */
  arrete: number | null;
  /** Vrai si l'adresse reçue n'est pas canonique : l'écran la corrige sans recharger. */
  corrige: boolean;
}

/**
 * Paramètres de l'adresse : valeur inconnue ou absente ramenée au défaut ; `affichage=cout` sans droit : `charge` ;
 * ancienne adresse `onglet=couts` : onglet `charge` et `affichage=cout` (sans droit : `charge`) ; `vue` retiré.
 */
export function parametresPilotage(
  search: URLSearchParams,
  moisCourant: string,
  peutCout: boolean,
): ParametresPilotage {
  const { debut, equipe, corrige: filtresCorriges } = parametresPlan(search, moisCourant);
  let corrige = filtresCorriges;
  const brut = search.get('onglet');
  // « Arrêtés » : administrateur et chef de projet seulement (ceux qui voient les coûts).
  const onglet: OngletTableau =
    brut === 'ecarts' ? 'ecarts' : brut === 'arretes' && peutCout ? 'arretes' : 'charge';
  if (brut !== onglet && brut !== 'couts') corrige = true;
  if (brut === 'couts') corrige = true;
  const idBrut = search.get('arrete');
  const idLu = idBrut !== null && /^[1-9]\d{0,9}$/.test(idBrut) ? Number(idBrut) : null;
  const arrete = onglet === 'arretes' && idLu !== null && idLu <= 2147483647 ? idLu : null;
  if (idBrut !== null && arrete === null) corrige = true;
  if (arrete !== null && String(arrete) !== idBrut) corrige = true;
  const demande = search.get('affichage');
  const demandeCout = demande === 'cout' || brut === 'couts';
  const affichage: Affichage =
    demande === 'realise-reste' ? 'realise-reste' : demandeCout && peutCout ? 'cout' : 'charge';
  const attendu = search.get('affichage');
  if (attendu !== affichage || (brut === 'couts' && attendu === null)) corrige = true;
  const r = search.get('regroupement');
  const regroupement: Regroupement = r === 'projet' ? 'projet' : 'ressource';
  if (r !== regroupement) corrige = true;
  if (search.has('vue')) corrige = true;
  const periode = lirePeriode(debut, search.get('fin'));
  if (periode.corrige) corrige = true;
  const fin = periode.fin === null ? {} : { fin: periode.fin };
  return { onglet, debut, ...fin, equipe, affichage, regroupement, arrete, corrige };
}

/** Adresse canonique de l'écran Pilotage. */
export function adressePilotage(p: {
  onglet: OngletTableau;
  debut: string;
  fin?: string | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  arrete?: number | null;
}): string {
  const equipe = p.equipe === 'toutes' ? '' : `&equipe=${p.equipe}`;
  const arrete = p.onglet === 'arretes' && p.arrete ? `&arrete=${p.arrete}` : '';
  const fin = p.fin ? `&fin=${p.fin}` : '';
  return `/pilotage?onglet=${p.onglet}&debut=${p.debut}${fin}${equipe}&affichage=${p.affichage}&regroupement=${p.regroupement}${arrete}`;
}

/** Adresse de l'export : colonnes affichées ; en Charge, jamais les deux colonnes de charge vendue (D-338). */
export function adresseExportTableau(p: {
  debut: string;
  fin?: string | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  colonnes: string[];
  arrete?: number;
}): string {
  const equipe = p.equipe === 'toutes' ? '' : `&equipe=${p.equipe}`;
  const colonnes = p.colonnes.filter(
    (c) => p.affichage === 'cout' || (c !== 'mesure.vendu' && c !== 'mesure.ecart_terminaison'),
  );
  const liste = colonnes.length === 0 ? '' : `&colonnes=${colonnes.join(',')}`;
  const arrete = p.arrete === undefined ? '' : `&arrete=${p.arrete}`;
  const fin = p.fin ? `&fin=${p.fin}` : '';
  return `/api/pilotage/export?debut=${p.debut}${fin}${equipe}&affichage=${p.affichage}&regroupement=${p.regroupement}${liste}${arrete}`;
}

/** Options de la bascule « Afficher » (§12.7 points 6 et 41 a) : « Coût » seulement avec le droit aux finances. */
export function optionsAffichage(
  peutCout: boolean,
  libelles: Libelles = LIBELLES_DEFAUT,
): { value: Affichage; label: string }[] {
  return [
    { value: 'charge', label: 'Charge' },
    { value: 'realise-reste', label: libelleDerive('{realise} / {reste}', libelles) },
    ...(peutCout ? [{ value: 'cout' as const, label: 'Coût' }] : []),
  ];
}
