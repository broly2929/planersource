// Adresse du tableau de Pilotage (SPEC §12.7 points 9 et 10, D-339). Aucune dépendance au DOM.
import { t } from '../langue';
import { libelleDerive, LIBELLES_DEFAUT, type Libelles } from '@planersource/engine';
import type { Affichage, Regroupement } from '../../../api/src/charge/tableau';
import { parametresPlan, type FiltreEquipe } from './logique';
import { exerciceContenant, exerciceValide, premierMoisExercice } from './exercice';
import { lirePeriode } from './periode';

export type OngletTableau = 'charge' | 'ecarts' | 'arretes';

export interface ParametresPilotage {
  onglet: OngletTableau;
  debut: string;
  /** Fin de la période (§12.7 point 33) : absent pour 12 mois. */
  fin?: string | undefined;
  /** Période « Exercice » (§12.7 point 45, D-416) : `debut` est le premier mois de l'exercice, sans `fin`. */
  periode?: 'exercice' | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  /** Arrêté de l'onglet « Arrêtés » (entier > 0) ; null : l'écran choisit le plus récent. */
  arrete: number | null;
  /** Bilan comparé à la situation en direct (§12.7 point 56, D-522) : onglet « Arrêtés » seulement. */
  comparer?: true | undefined;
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
  debutExercice = 1,
): ParametresPilotage {
  const { debut: debutLu, equipe, corrige: filtresCorriges } = parametresPlan(search, moisCourant);
  let corrige = filtresCorriges;
  let debut = debutLu;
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
  const comparerBrut = search.get('comparer');
  const comparer =
    onglet === 'arretes' && comparerBrut === 'oui' ? { comparer: true as const } : {};
  if (comparerBrut !== null && !('comparer' in comparer)) corrige = true;
  const demande = search.get('affichage');
  const demandeCout = demande === 'cout' || brut === 'couts';
  const affichage: Affichage =
    demande === 'realise-reste' ? 'realise-reste' : demandeCout && peutCout ? 'cout' : 'charge';
  const attendu = search.get('affichage');
  if (attendu !== affichage || (brut === 'couts' && attendu === null)) corrige = true;
  const r = search.get('regroupement');
  // « Par équipe » (D-415, §12.7 point 42 j) : absent du Bilan à date, ramené à `ressource` sur l'onglet « Arrêtés ».
  const regroupement: Regroupement =
    r === 'projet' ? 'projet' : r === 'equipe' && onglet !== 'arretes' ? 'equipe' : 'ressource';
  if (r !== regroupement) corrige = true;
  if (search.has('vue')) corrige = true;
  // Exercice (§12.7 point 45) : `debut` ramené au premier mois de l'exercice qui le contient, `fin` retiré ; exercice
  // hors bornes ou autre valeur de `periode` : `periode` retiré. Chaque fois, adresse corrigée.
  const periodeBrute = search.get('periode');
  let exercice = false;
  if (periodeBrute !== null) {
    const annee = exerciceContenant(debut, debutExercice);
    if (periodeBrute === 'exercice' && exerciceValide(annee)) {
      exercice = true;
      const premier = premierMoisExercice(annee, debutExercice);
      if (premier !== debut || search.has('fin')) corrige = true;
      debut = premier;
    } else corrige = true;
  }
  if (exercice) {
    return {
      onglet,
      debut,
      periode: 'exercice',
      equipe,
      affichage,
      regroupement,
      arrete,
      ...comparer,
      corrige,
    };
  }
  const periode = lirePeriode(debut, search.get('fin'));
  if (periode.corrige) corrige = true;
  const fin = periode.fin === null ? {} : { fin: periode.fin };
  return { onglet, debut, ...fin, equipe, affichage, regroupement, arrete, ...comparer, corrige };
}

/** Adresse canonique de l'écran Pilotage. */
export function adressePilotage(p: {
  onglet: OngletTableau;
  debut: string;
  fin?: string | undefined;
  periode?: 'exercice' | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  arrete?: number | null;
  comparer?: true | undefined;
}): string {
  const equipe = p.equipe === 'toutes' ? '' : `&equipe=${p.equipe}`;
  const comparer = p.onglet === 'arretes' && p.comparer ? '&comparer=oui' : '';
  const arrete = p.onglet === 'arretes' && p.arrete ? `&arrete=${p.arrete}` : '';
  // Exercice : `periode=exercice` à la place de `fin` (§12.7 point 45).
  const fin = p.periode === 'exercice' ? '&periode=exercice' : p.fin ? `&fin=${p.fin}` : '';
  return `/pilotage?onglet=${p.onglet}&debut=${p.debut}${fin}${equipe}&affichage=${p.affichage}&regroupement=${p.regroupement}${arrete}${comparer}`;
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
    { value: 'charge', label: t('Charge') },
    { value: 'realise-reste', label: libelleDerive('{realise} / {reste}', libelles) },
    ...(peutCout ? [{ value: 'cout' as const, label: t('Coût') }] : []),
  ];
}

/** Options de la liste « Regroupement » (§12.7 points 6 et 42 a) : « Par équipe » absent du Bilan à date. */
export function optionsRegroupement(
  onglet: OngletTableau,
): { value: Regroupement; label: string }[] {
  return [
    { value: 'ressource', label: t('Par ressource') },
    { value: 'projet', label: t('Par projet') },
    ...(onglet === 'arretes' ? [] : [{ value: 'equipe' as const, label: t('Par équipe') }]),
  ];
}

/**
 * Options de la liste « Période » (§12.7 points 32, 44 et 46) : « Plan de charge » : 12, 24, 36 mois, « Exercice »,
 * « Personnalisée » ; « Bilan à date » : « 12 mois » et « Exercice ».
 */
export function optionsPeriode(
  onglet: OngletTableau,
): { value: '12' | '24' | '36' | 'exercice' | 'perso'; label: string }[] {
  if (onglet === 'arretes') {
    return [
      { value: '12', label: t('12 mois') },
      { value: 'exercice', label: t('Exercice') },
    ];
  }
  return [
    { value: '12', label: t('12 mois') },
    { value: '24', label: t('24 mois') },
    { value: '36', label: t('36 mois') },
    { value: 'exercice', label: t('Exercice') },
    { value: 'perso', label: t('Personnalisée') },
  ];
}
