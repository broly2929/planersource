// Geste d'ordre des projets de l'administrateur (D-289, SPEC §5.10 point 8) : poignée de glisser-déposer natif, boutons
// « Monter » et « Descendre », envoi de la fratrie complète. Partagé par l'Accueil et l'écran Projets.
import { t } from '../langue';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useState, type DragEvent, type ReactNode } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { BoutonIcone } from '../components/BoutonIcone';
import { Notification } from '../components/Notification';
import { corpsOrdre, deplacer, inserer, limites, type Ordre, type ProjetOrdre } from './ordre';

export const MESSAGE_ORDRE_ENREGISTRE = t('Ordre enregistré.');
export const MESSAGE_ORDRE_REFUSE = t('L’ordre des projets n’a pas été enregistré. Réessayez.');

export interface GestesOrdre {
  /** Poignée et boutons de la ligne d'un projet ; `null` hors administrateur. */
  /** `serre` : cibles de 24 px, pour les lignes de 26 px du tableau Gantt (D-306). */
  controles: (p: { id: number; nom: string }, serre?: boolean) => ReactNode;
  /** Attributs de la zone qui reçoit un projet glissé (cellule Nom) ; vide hors administrateur. */
  zoneDepot: (id: number) => Record<string, unknown>;
  /** Message de refus (`role="alert"`) ; `null` sans refus. */
  alerte: ReactNode;
  /** « Ordre enregistré. » (`role="status"`) après un geste réussi ; `null` sinon (D-309). */
  succes: ReactNode;
}

/**
 * @param projets tous les projets lus (la fratrie envoyée est complète, clos masqués compris)
 * @param visibles identifiants des projets affichés à l'écran
 * @param recharger relit la liste des projets après un succès
 * @param options `sansBoutons` : poignée seule, sans « Monter » ni « Descendre » (Accueil, D-316 : souris seulement)
 */
export function useOrdreProjets(
  projets: ProjetOrdre[],
  visibles: ReadonlySet<number>,
  recharger: () => void,
  options: { sansBoutons?: boolean } = {},
): GestesOrdre {
  const { etat } = useAuth();
  const admin = etat.statut === 'connecte' && etat.user.role === 'administrateur';
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState(false);
  const [enregistre, setEnregistre] = useState(false);
  const [glisse, setGlisse] = useState<number | null>(null);
  const [survol, setSurvol] = useState<{ id: number; apres: boolean } | null>(null);

  const envoyer = async (ordre: Ordre | null) => {
    if (!ordre || enCours) return;
    setRefus(false);
    setEnregistre(false);
    setEnCours(true);
    try {
      await api('/api/projets/ordre', { method: 'PUT', body: corpsOrdre(ordre) });
      recharger();
      setEnregistre(true);
    } catch {
      setRefus(true);
    } finally {
      setEnCours(false);
    }
  };

  const alerte = refus ? <Notification type="erreur">{MESSAGE_ORDRE_REFUSE}</Notification> : null;
  const succes = enregistre ? (
    <Notification type="succes">{MESSAGE_ORDRE_ENREGISTRE}</Notification>
  ) : null;
  if (!admin) return { controles: () => null, zoneDepot: () => ({}), alerte: null, succes: null };

  const controles = ({ id, nom }: { id: number; nom: string }, serre = false) => {
    const { premier, dernier } = limites(projets, id, visibles);
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 ${enCours ? 'opacity-60' : ''}`}
        aria-busy={enCours}
      >
        <button
          type="button"
          draggable={!enCours}
          disabled={enCours}
          tabIndex={-1}
          aria-label={t('Déplacer {0}', nom)}
          title={t('Déplacer {0}', nom)}
          data-poignee-ordre={id}
          onDragStart={(e: DragEvent) => {
            e.dataTransfer.setData('text/plain', String(id));
            e.dataTransfer.effectAllowed = 'move';
            setGlisse(id);
          }}
          onDragEnd={() => {
            setGlisse(null);
            setSurvol(null);
          }}
          className={`inline-flex ${serre ? 'size-6' : 'size-8'} cursor-grab items-center justify-center rounded-ui border border-transparent text-texte-second hover:bg-surface-entete active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
        {!options.sansBoutons && (
          <>
            <BoutonIcone
              serre={serre}
              libelle={t('Monter {0}', nom)}
              icone={ArrowUp}
              disabled={premier || enCours}
              onClick={() => void envoyer(deplacer(projets, id, 'monter', visibles))}
            />
            <BoutonIcone
              serre={serre}
              libelle={t('Descendre {0}', nom)}
              icone={ArrowDown}
              disabled={dernier || enCours}
              onClick={() => void envoyer(deplacer(projets, id, 'descendre', visibles))}
            />
          </>
        )}
      </span>
    );
  };

  // Sens du trait d'insertion : celui de `inserer` (la source est placée avant ou après la cible).
  const sens = (cible: number) => {
    if (glisse === null) return null;
    const o = inserer(projets, glisse, cible);
    return o ? o.ids.indexOf(glisse) > o.ids.indexOf(cible) : null;
  };

  const zoneDepot = (id: number) => ({
    'data-ordre-cible': id,
    ...(glisse === id ? { 'data-ligne-source': '' } : {}),
    ...(survol?.id === id ? { 'data-insertion': survol.apres ? 'apres' : 'avant' } : {}),
    className:
      'flex items-center gap-2 data-[ligne-source]:opacity-50 data-[insertion=avant]:shadow-[inset_0_2px_0_0_var(--color-accent)] data-[insertion=apres]:shadow-[inset_0_-2px_0_0_var(--color-accent)] data-[insertion]:bg-accent-bg',
    onDragOver: (e: DragEvent) => {
      const apres = sens(id);
      if (apres === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (survol?.id !== id || survol.apres !== apres) setSurvol({ id, apres });
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(null);
    },
    onDrop: (e: DragEvent) => {
      if (glisse === null) return;
      e.preventDefault();
      const source = glisse;
      setGlisse(null);
      setSurvol(null);
      void envoyer(inserer(projets, source, id));
    },
  });

  return { controles, zoneDepot, alerte, succes };
}
