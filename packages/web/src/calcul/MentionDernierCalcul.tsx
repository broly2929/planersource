import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { texteDernierCalcul, type ReponseDernierCalcul } from './dernier';

/**
 * Dernier calcul (D-318 point 7) : lu au chargement, relu par `relire` après un calcul réussi ; échec de la
 * lecture : rien. Une réponse arrivée après une lecture plus récente est ignorée.
 */
export function useDernierCalcul(actif: boolean) {
  const [lu, setLu] = useState<ReponseDernierCalcul | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!actif) return;
    let annule = false;
    api<ReponseDernierCalcul>('/api/calcul/dernier')
      .then((r) => !annule && setLu(r))
      .catch(() => !annule && setLu(null));
    return () => {
      annule = true;
    };
  }, [actif, version]);
  const relire = useCallback(() => setVersion((v) => v + 1), []);
  return { lu: actif ? lu : null, relire };
}

/** Mention « Dernier calcul … » ou « Aucun calcul », en `role="status"`, près des boutons de zoom. */
export function MentionDernierCalcul({ lu }: { lu: ReponseDernierCalcul | null }) {
  if (!lu) return null;
  return (
    <p role="status" className="text-petit whitespace-nowrap text-texte-aide">
      {texteDernierCalcul(lu.dernier)}
    </p>
  );
}
