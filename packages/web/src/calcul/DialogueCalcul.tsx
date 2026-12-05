import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { phraseNombreProjets, type ReponseDernierCalcul } from './dernier';
import { messageRefus } from './logique';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Chargement } from '../components/Etat';
import { Field } from '../components/Field';
import { Notification } from '../components/Notification';
import { dateLocale } from '../gantt/echelle';

export interface AvertissementCalcul {
  code: string;
  assignation_id: number;
  reste: number;
}

export interface ReponseCalcul {
  d0: string;
  horizon: string;
  projets: number[];
  ignores: unknown[];
  lignes: number;
  avertissements: AvertissementCalcul[];
}

type Lecture = { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; nombre: number };

/** Noms des éléments du projet affiché, pour nommer les éléments d'un refus. */
async function nomsElements(projetId: number): Promise<Map<number, string>> {
  try {
    const gantt = await api<{ elements: { id: number; nom: string }[] }>(
      `/api/projets/${projetId}/gantt`,
    );
    return new Map(gantt.elements.map((e) => [e.id, e.nom]));
  } catch {
    return new Map();
  }
}

/** Texte d'un refus de POST /api/calcul (3c points 8 et 10). */
function texteRefusCalcul(err: unknown, noms: Map<number, string>): string {
  const refus =
    err instanceof ApiError
      ? {
          status: err.status,
          ...(err.code === undefined ? {} : { code: err.code }),
          ...(err.ids === undefined ? {} : { ids: err.ids }),
        }
      : { status: 0 };
  return messageRefus(refus, noms);
}

/** Dialogue « Calculer le planning » (SPEC §6, D-074 ; calcul global, D-318 point 6). */
export function DialogueCalcul({
  projetId,
  noms,
  onSucces,
  onFermer,
}: {
  projetId?: number;
  noms?: Map<number, string>;
  onSucces: (reponse: ReponseCalcul) => void;
  onFermer: () => void;
}) {
  const [lecture, setLecture] = useState<Lecture>({ statut: 'chargement' });
  const [d0, setD0] = useState(() => dateLocale(new Date()));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    let annule = false;
    api<ReponseDernierCalcul>('/api/calcul/dernier')
      .then((r) => !annule && setLecture({ statut: 'ok', nombre: r.nombre_projets }))
      .catch(() => !annule && setLecture({ statut: 'erreur' }));
    return () => {
      annule = true;
    };
  }, []);

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      const reponse = await api<ReponseCalcul>('/api/calcul', { method: 'POST', body: { d0 } });
      onSucces(reponse);
    } catch (err) {
      setErreur(
        texteRefusCalcul(
          err,
          noms ??
            (projetId === undefined ? new Map<number, string>() : await nomsElements(projetId)),
        ),
      );
      setEnCours(false);
    }
  };

  return (
    <Dialog
      sansGarde
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre="Calculer le planning"
      description="Choisissez la date de début du calcul."
    >
      {lecture.statut === 'chargement' && <Chargement libelle="Chargement des projets…" />}
      {lecture.statut === 'erreur' && (
        <Notification type="erreur">Impossible de charger les projets.</Notification>
      )}
      {lecture.statut === 'ok' && (
        <form onSubmit={soumettre} className="flex flex-col gap-4">
          {erreur && <Notification type="erreur">{erreur}</Notification>}
          <p className="text-texte-fort">{phraseNombreProjets(lecture.nombre)}</p>
          <Field
            label="Date de début du calcul"
            type="date"
            required
            value={d0}
            onChange={(e) => setD0(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variante="secondaire" onClick={onFermer}>
              Annuler
            </Button>
            <Button type="submit" enCours={enCours} disabled={d0 === ''}>
              Calculer
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
