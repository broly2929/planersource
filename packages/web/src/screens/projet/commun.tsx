import { t } from '../../langue';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '../../api';
import { Button } from '../../components/Button';
import { useEnvoiEnCours, useFermeture } from '../../components/Dialog';
import { Notification } from '../../components/Notification';
import { deplaceEntreTemps, TEXTE_DEPLACE } from '../../elementDeplace';
import { creerChargeur } from './chargements';

export type Etat<T> =
  { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; donnees: T };

/** Chargement d'une ressource API avec les états chargement / erreur / ok. */
export function useListe<T>(chemin: string) {
  const [etat, setEtat] = useState<Etat<T>>({ statut: 'chargement' });
  // D-209 : la réponse d'un chargement lancé avant une mise à jour locale (`modifier`) est périmée : elle est
  // ignorée, et le chargement est relancé pour relire l'état du serveur après cette mise à jour. D-311 : de deux
  // chargements, seule la réponse du dernier lancé est appliquée, quel que soit l'ordre d'arrivée. D-331 : le
  // nettoyage de l'effet abandonne le chargement en cours (double montage de StrictMode : un seul GET effectif) ;
  // un abandon n'est jamais appliqué.
  const chargeur = useRef(creerChargeur());
  const charger = useCallback(() => {
    chargeur.current.lancer((signal) => api<T>(chemin, { signal }), setEtat);
  }, [chemin]);
  useEffect(() => {
    charger();
    return () => chargeur.current.abandonner();
  }, [charger]);
  /** Remplace les données chargées (mise à jour locale sans rechargement). */
  const modifier = useCallback(
    (f: (donnees: T) => T) => {
      setEtat((e) => (e.statut === 'ok' ? { statut: 'ok', donnees: f(e.donnees) } : e));
      if (chargeur.current.modifier()) charger();
    },
    [charger],
  );
  return [etat, charger, modifier] as const;
}

export const CODE_UTILISE = t('Ce code est déjà utilisé.');
export const PARENT_IMPOSSIBLE = t('Ce projet parent n’est pas possible.');
export const ENFANTS_PROJET = t('Ce projet a des sous-projets ou des activités non clos.');
export const ENFANTS_ACTIVITE = t('Cette activité a des sous-activités non closes.');
export const PARENT_CLOS_ELEMENT = t('Le projet ou l’activité parente est clos.');
export const PARENT_CLOS_PROJET = t('Le projet parent est clos.');
export const PARENT_ASSIGNE = t(
  'Une activité avec des ressources assignées ne peut pas avoir d’enfant.',
);
export const DEPENDANCE_HIERARCHIE = t(
  'Une dépendance relie cet élément à l’une de ses activités parentes.',
);
export const VENDU_BRANCHE = t(
  'Une seule charge vendue par branche : une activité parente ou une sous-activité en porte déjà une.',
);
export const ENVELOPPE_MODE = t(
  "Retirez d'abord les assignations : une activité parente ne les garde qu'en « Charge d'équipe ».",
);
export const ENVELOPPE_IMBRIQUEE = t(
  "Une seule enveloppe par branche : une activité parente porte déjà une charge d'équipe.",
);
export const PROJET_MODELE = t(
  'Un modèle ne peut ni donner ni recevoir d’activité d’un autre projet.',
);
export const PROJET_CLOS = t('L’un des deux projets, ou un projet parent, est clos.');
export const BORNE_COUPEE = t(
  'Une activité étalée et ses bornes « Après » et « Avant » doivent rester dans le même projet.',
);
/** Activité close (D-532) : pas de reste à faire en plus. */
export const ACTIVITE_CLOSE = t(
  'L’activité est close : rouvrez-la pour lui donner du reste à faire.',
);
export const DATES_INCOHERENTES = t(
  'Modification refusée : la fin validée précède le début validé.',
);

/** Texte d'un 422 d'après son champ `code` (D-083 (9)), ou null si le code est absent ou autre. */
export function texteRefusCode(err: ApiError, cible: 'projet' | 'element'): string | null {
  switch (err.code) {
    case 'enfants_ouverts':
      return cible === 'projet' ? ENFANTS_PROJET : ENFANTS_ACTIVITE;
    case 'parent_clos':
      return cible === 'projet' ? PARENT_CLOS_PROJET : PARENT_CLOS_ELEMENT;
    case 'arborescence_invalide':
      return PARENT_IMPOSSIBLE;
    case 'dates_incoherentes':
      return cible === 'element' ? DATES_INCOHERENTES : null;
    case 'parent_assigne':
      return cible === 'element' ? PARENT_ASSIGNE : null;
    case 'vendu_branche':
      return cible === 'element' ? VENDU_BRANCHE : null;
    case 'enveloppe_mode':
      return cible === 'element' ? ENVELOPPE_MODE : null;
    case 'enveloppe_imbriquee':
      return cible === 'element' ? ENVELOPPE_IMBRIQUEE : null;
    case 'dependance_hierarchie':
      return cible === 'element' ? DEPENDANCE_HIERARCHIE : null;
    case 'projet_modele':
      return cible === 'element' ? PROJET_MODELE : null;
    case 'activite_close':
      return cible === 'element' ? ACTIVITE_CLOSE : null;
    case 'projet_clos':
      return cible === 'element' ? PROJET_CLOS : null;
    case 'borne_coupee':
      return cible === 'element' ? BORNE_COUPEE : null;
    default:
      return null;
  }
}

/** Refus 503 du verrou de planification (D-412 (0), (4)) : affiché tel quel à la place des autres refus. */
export const CALCUL_EN_COURS = 'Calcul en cours, réessayez';
const calculEnCours = (err: unknown): boolean =>
  err instanceof ApiError && err.status === 503 && err.erreur === CALCUL_EN_COURS;

/** Texte de l'alerte d'un geste refusé (D-088 (6), D-094 (6)). */
export function texteRefusGeste(err: unknown): string {
  if (calculEnCours(err)) return t(CALCUL_EN_COURS);
  if (deplaceEntreTemps(err)) return TEXTE_DEPLACE;
  if (err instanceof ApiError) {
    if (err.status === 400) return t('Modification refusée : dates invalides.');
    if (err.status === 422) {
      return texteRefusCode(err, 'element') ?? t('Cette opération enfreint une règle du planning.');
    }
    if (err.status === 403 || err.status === 404) {
      return t('Modification impossible : rechargez la page.');
    }
  }
  return t('Modification impossible pour le moment. Réessayez.');
}

/** Texte de l'alerte d'un déplacement refusé (D-108 (10)) ; les autres cas : `texteRefusGeste`. */
export function texteRefusDeplacement(err: unknown): string {
  if (err instanceof ApiError && err.status === 400) {
    return t('Modification refusée : données invalides.');
  }
  if (err instanceof ApiError && err.status === 409) {
    return TEXTE_DEPLACE;
  }
  return texteRefusGeste(err);
}

/** Texte de l'alerte d'une création de lien refusée (D-104 (6)) ; les autres cas : `texteRefusGeste`. */
export function texteRefusCreationLien(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return t('Cette dépendance existe déjà.');
    if (err.status === 400) return t('Modification refusée : données invalides.');
  }
  return texteRefusGeste(err);
}

/** Message d'un 409 : fixe, ou choisi d'après l'erreur renvoyée par l'API. */
export type Conflit = string | ((err: ApiError) => string);

export function messageErreur(
  err: unknown,
  conflit?: Conflit,
  cible?: 'projet' | 'element',
): string {
  if (calculEnCours(err)) return t(CALCUL_EN_COURS);
  if (deplaceEntreTemps(err)) return TEXTE_DEPLACE;
  if (err instanceof ApiError) {
    if (err.status === 400) return t('Données invalides : vérifiez les champs.');
    if (err.status === 403) return t('Vous n’avez pas le droit d’effectuer cette action.');
    if (err.status === 409) {
      return typeof conflit === 'function'
        ? conflit(err)
        : (conflit ?? t('Cet élément existe déjà.'));
    }
    if (err.status === 422) {
      const parCode = cible ? texteRefusCode(err, cible) : null;
      return parCode ?? t('Cette opération enfreint une règle du planning.');
    }
  }
  return t('Opération impossible pour le moment. Réessayez.');
}

/** Formulaire de dialogue : erreur API affichée dans le dialogue, qui reste ouvert. */
export function FormulaireDialogue<T = unknown>({
  libelle,
  envoyer,
  onSucces,
  onAnnuler,
  conflit,
  valider,
  cible,
  inactif = false,
  texteErreur,
  children,
}: {
  libelle: string;
  envoyer: () => Promise<T>;
  onSucces: (resultat: T) => void;
  /** Absent : pas de bouton « Annuler » (page plein écran). */
  onAnnuler?: () => void;
  /** Message affiché sur un 409 (sinon « Cet élément existe déjà. »). */
  conflit?: Conflit;
  /** Validation locale avant l'envoi : renvoie un message de refus, ou null si tout va bien. */
  valider?: () => string | null;
  /** Texte d'un 422 d'après son seul `code` (D-083 (9), (14)), sinon message générique. */
  cible?: 'projet' | 'element';
  /** Bouton d'envoi inactif (rien n'a changé). */
  inactif?: boolean;
  /** Texte d'une erreur, à la place du texte par code HTTP (ex. `texteRefusDeplacement`). */
  texteErreur?: (err: unknown) => string;
  children: ReactNode;
}) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  useEnvoiEnCours(enCours);
  const fermer = useFermeture(onAnnuler ?? (() => undefined));
  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    const refus = valider?.() ?? null;
    setErreur(refus);
    if (refus) return;
    setEnCours(true);
    try {
      onSucces(await envoyer());
    } catch (err) {
      setErreur(texteErreur ? texteErreur(err) : messageErreur(err, conflit, cible));
      setEnCours(false);
    }
  };
  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4">
      {erreur && <Notification type="erreur">{erreur}</Notification>}
      {children}
      <div className="flex justify-end gap-2">
        {onAnnuler && (
          <Button variante="secondaire" onClick={fermer}>
            {t('Annuler')}
          </Button>
        )}
        <Button type="submit" enCours={enCours} disabled={inactif}>
          {libelle}
        </Button>
      </div>
    </form>
  );
}

export interface Affectation {
  id: number;
  ressource_id: number;
  taux: number;
  date_debut: string | null;
  date_fin: string | null;
}

/** Classes d'un onglet Radix (fiche projet, écran Utilisateurs). */
export const ONGLET =
  'h-8 border-b-2 border-transparent px-3 text-texte-second hover:text-texte data-[state=active]:border-b-2 data-[state=active]:border-accent data-[state=active]:font-semibold data-[state=active]:text-texte';
