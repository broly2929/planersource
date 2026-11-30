import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { joursSurcharge, type LigneTravail } from './surcharge';
import { planifierLectures } from './travail';

interface ElementListe {
  type: string;
  est_parent?: boolean | undefined;
  drapeaux: string[];
}

/**
 * Jours rouges des projets affichés (D-114 (3), D-312) : après chaque chargement de la liste d'éléments d'un projet,
 * `GET /api/projets/:id/travail` si une activité feuille porte `surcharge`, aucun appel sinon. Un échec n'affiche rien
 * pour ce projet. Une réponse arrivée après un chargement plus récent de ce projet est ignorée : elle n'est
 * appliquée que si la liste qui l'a demandée est encore celle du projet. Résultat : élément → jours en surcharge.
 */
export function useJoursRouges(
  sources: ReadonlyMap<number, ElementListe[]>,
): Map<number, string[]> {
  const vus = useRef(new Map<number, ElementListe[]>());
  const [lignes, setLignes] = useState<ReadonlyMap<number, LigneTravail[]>>(new Map());
  useEffect(() => {
    const { lire, effacer } = planifierLectures(vus.current, sources);
    for (const id of [...vus.current.keys()]) if (!sources.has(id)) vus.current.delete(id);
    for (const [id, elements] of sources) vus.current.set(id, elements);
    if (effacer.length > 0) {
      setLignes((m) => (effacer.some((id) => m.has(id)) ? sansProjets(m, effacer) : m));
    }
    for (const id of lire) {
      const demandee = sources.get(id);
      const poser = (l: LigneTravail[]) => {
        if (vus.current.get(id) === demandee) setLignes((m) => new Map(m).set(id, l));
      };
      api<{ lignes: LigneTravail[] }>(`/api/projets/${id}/travail`).then(
        (r) => poser(r.lignes),
        () => poser([]),
      );
    }
  }, [sources]);
  return useMemo(() => joursSurcharge([...lignes.values()].flat()), [lignes]);
}

function sansProjets(m: ReadonlyMap<number, LigneTravail[]>, ids: number[]) {
  const n = new Map(m);
  for (const id of ids) n.delete(id);
  return n;
}
