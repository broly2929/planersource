import { useEffect, useState } from 'react';
import { api } from '../../api';
import { bandeau, encart, enveloppeDe, type ActiviteEnveloppe } from '../../enveloppe';
import type { Enveloppe, PartBandeau } from '../../enveloppe';
import { formaterNombre } from '../../gantt/libelles';
import { t } from '../../langue';
import { Notification } from '../../components/Notification';

/**
 * Enveloppe où est prise la charge d'un élément placé sous `parent` (null : racine), D-518 point 4. Lue quand `actif`
 * devient vrai (dialogue qui montre l'encart), donc à jour à chaque ouverture ; sans réponse, pas d'encart.
 */
export function useEnveloppe(projetId: number, actif = true) {
  const [activites, setActivites] = useState<ActiviteEnveloppe[]>([]);
  useEffect(() => {
    if (!actif) return;
    const abandon = new AbortController();
    api<ActiviteEnveloppe[]>(`/api/projets/${projetId}/activites`, { signal: abandon.signal })
      .then(setActivites)
      .catch(() => undefined);
    return () => {
      abandon.abort();
      setActivites([]);
    };
  }, [projetId, actif]);
  return {
    /** Sous le parent `parent`. */
    sous: (parent: number | null) => enveloppeDe(activites, parent),
    /** Au-dessus de l'activité `id`. */
    auDessus: (id: number) => enveloppeAuDessus(activites, id),
  };
}

/** Enveloppe au-dessus de l'activité `id`, elle-même exclue. */
export const enveloppeAuDessus = (
  activites: readonly ActiviteEnveloppe[],
  id: number,
): Enveloppe | null =>
  enveloppeDe(activites, activites.find((a) => a.id === id)?.parent_id ?? null);

/** Encart « Reste à détailler » (D-518 point 4) ; `ajout` : charge ajoutée au détail, null si elle n'est pas connue. */
export function EncartEnveloppe({
  enveloppe,
  ajout = null,
}: {
  enveloppe: Enveloppe | null;
  ajout?: number | null;
}) {
  const e = encart(enveloppe, ajout);
  if (e === null) return null;
  return (
    <Notification type={e.depasse ? 'avertissement' : 'info'}>
      <p className="font-semibold">{e.titre}</p>
      <p>{e.texte}</p>
    </Notification>
  );
}

const COULEURS: Record<PartBandeau['cle'], string> = {
  realise: 'border-accent bg-accent',
  detail: 'border-accent bg-accent/45',
  'non-detaille': 'border-dashed border-accent bg-surface',
  depassement: 'border-flag bg-flag',
};

/** Bandeau « Enveloppe de n j » de l'onglet « Charge » (D-518 point 3) : bilan, barre empilée et légende. */
export function BandeauEnveloppe({
  enveloppe,
  reel,
}: {
  enveloppe: Enveloppe | undefined;
  reel: number;
}) {
  const b = enveloppe ? bandeau(enveloppe, reel) : null;
  if (b === null) return null;
  return (
    <section
      aria-label={b.titre}
      className="flex flex-col gap-2 rounded-ui border border-bordure bg-surface-alt px-3 py-2"
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold text-texte-fort">{b.titre}</span>
        <span className="text-texte-second">{b.bilan}</span>
      </p>
      <div aria-hidden className="flex h-4 gap-0.5">
        {b.parts.map((p) => (
          <span
            key={p.cle}
            className={`min-w-1 rounded-ui border ${COULEURS[p.cle]}`}
            style={{ flex: `${p.jours} 1 0` }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-petit text-texte-second">
        {b.parts.map((p) => (
          <li key={p.cle} className="flex items-center gap-1">
            <span aria-hidden className={`size-3 rounded-ui border ${COULEURS[p.cle]}`} />
            {t('{0} : {1} j', p.nom, formaterNombre(p.jours))}
          </li>
        ))}
      </ul>
    </section>
  );
}
