import { t } from '../../langue';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { projetsDestination, type ProjetListe } from '../../projets/projetsOuverts';
import { creerChargeur, type Resultat } from './chargements';
import { FormulaireDialogue, texteRefusDeplacement, useListe } from './commun';

export interface LigneDeplacement {
  id: number;
  type: 'activite' | 'jalon';
  parent_id: number | null;
  wbs: string;
  nom: string;
}

/** Descendants d'un élément, à tous les niveaux. */
function descendants(lignes: LigneDeplacement[], id: number): Set<number> {
  const trouves = new Set<number>();
  let ajoute = true;
  while (ajoute) {
    ajoute = false;
    for (const l of lignes) {
      if (
        l.parent_id !== null &&
        (l.parent_id === id || trouves.has(l.parent_id)) &&
        !trouves.has(l.id)
      ) {
        trouves.add(l.id);
        ajoute = true;
      }
    }
  }
  return trouves;
}

/** Projet d'arrivée d'un déplacement vers un autre projet. */
export interface ProjetArrivee {
  id: number;
  libelle: string;
}

type Lecture = { projet: string } & Resultat<LigneDeplacement[]>;

/**
 * Dialogue « Déplacer » (D-108 (11), D-503) : changement de parent, fin de fratrie (rang omis), dans le projet ou vers
 * un autre projet où l'utilisateur écrit.
 */
export function FormulaireDeplacement({
  projetId,
  ligne,
  lignes,
  onSucces,
  onAnnuler,
}: {
  projetId: number;
  ligne: LigneDeplacement;
  /** Éléments du projet dans l'ordre WBS. */
  lignes: LigneDeplacement[];
  /** `arrivee` : le projet choisi ; null si l'élément reste dans le sien. */
  onSucces: (arrivee: ProjetArrivee | null) => void;
  onAnnuler: () => void;
}) {
  const courant = String(projetId);
  const initial = ligne.parent_id === null ? '' : String(ligne.parent_id);
  const [projet, setProjet] = useState(courant);
  const [parent, setParent] = useState(initial);
  const [projets] = useListe<ProjetListe[]>('/api/projets');
  const [modeles] = useListe<ProjetListe[]>('/api/modeles');
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const chargeur = useRef(creerChargeur());
  const autre = projet !== courant;
  useEffect(() => {
    if (!autre) return;
    const c = chargeur.current;
    c.lancer(
      (signal) => api<LigneDeplacement[]>(`/api/projets/${projet}/planning`, { signal }),
      (r) => setLecture({ projet, ...r }),
    );
    return () => c.abandonner();
  }, [autre, projet]);
  // lecture d'un projet choisi avant : ignorée
  const lue = lecture?.projet === projet ? lecture : null;
  const elements = !autre ? lignes : lue?.statut === 'ok' ? lue.donnees : [];
  const exclus = descendants(lignes, ligne.id);
  const optionsProjets = projetsDestination(
    projetId,
    projets.statut === 'ok' ? projets.donnees : [],
    modeles.statut === 'ok' ? modeles.donnees : [],
  );
  const options = [
    { value: '', label: t('Racine du projet') },
    ...elements
      .filter((l) => l.type === 'activite' && l.id !== ligne.id && !exclus.has(l.id))
      .map((l) => ({ value: String(l.id), label: `${l.wbs} ${l.nom}` })),
  ];
  const choisirProjet = (id: string) => {
    setProjet(id);
    setParent(id === courant ? initial : '');
    setLecture(null);
  };
  const parentId = parent === '' ? null : Number(parent);
  return (
    <FormulaireDialogue
      libelle={t('Déplacer')}
      envoyer={() =>
        api(`/api/elements/${ligne.id}/deplacer`, {
          method: 'POST',
          body: autre
            ? { projet_id: Number(projet), parent_id: parentId }
            : { parent_id: parentId },
        })
      }
      onSucces={() =>
        onSucces(
          autre
            ? {
                id: Number(projet),
                libelle: optionsProjets.find((o) => o.value === projet)?.label ?? '',
              }
            : null,
        )
      }
      onAnnuler={onAnnuler}
      inactif={autre ? lue?.statut !== 'ok' : parent === initial}
      texteErreur={texteRefusDeplacement}
    >
      <Select
        label={t('Projet')}
        value={projet}
        onChange={(e) => choisirProjet(e.target.value)}
        options={optionsProjets}
      />
      <Select
        label={t('Activité parente')}
        value={parent}
        onChange={(e) => setParent(e.target.value)}
        options={options}
      />
      {lue?.statut === 'erreur' && (
        <Notification type="erreur">
          {t('Impossible de charger les activités de ce projet.')}
        </Notification>
      )}
      {autre && (
        <p role="status" className="text-petit text-texte-second">
          {t(
            'Les sous-activités, les personnes assignées et les jours déjà imputés suivent. Le réalisé et les coûts passent au projet choisi.',
          )}
        </p>
      )}
    </FormulaireDialogue>
  );
}
