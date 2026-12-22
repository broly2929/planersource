import { t } from '../../langue';
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch } from 'react';
import { Button } from '../../components/Button';
import { TEXTES_AIDE, type EtatAide, type EvenementAide, type OngletAide } from './aide-logique';

/**
 * Bouton « ? » d'un onglet du Pilotage et son encadré non modal (SPEC §12.7 point 17, D-352). L'état est tenu par
 * l'écran (un seul encadré ouvert) ; ici : fermeture par Échap et par clic en dehors, focus rendu au bouton, encadré
 * gardé dans la fenêtre. Aucun appel réseau, aucune mémorisation.
 */
export function AideOnglet({
  onglet,
  etat,
  envoyer,
}: {
  onglet: OngletAide;
  etat: EtatAide;
  envoyer: Dispatch<EvenementAide>;
}) {
  const { titre, texte } = TEXTES_AIDE[onglet];
  const ouvert = etat.ouvert === onglet;
  const racine = useRef<HTMLDivElement>(null);
  const encadre = useRef<HTMLDivElement>(null);
  const [decalage, setDecalage] = useState(0);
  const id = `aide-pilotage-${onglet}`;

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') envoyer({ type: 'echap' });
    };
    const surClic = (e: PointerEvent) => {
      if (e.target instanceof Node && !racine.current?.contains(e.target)) {
        envoyer({ type: 'dehors' });
      }
    };
    document.addEventListener('keydown', surTouche);
    document.addEventListener('pointerdown', surClic);
    return () => {
      document.removeEventListener('keydown', surTouche);
      document.removeEventListener('pointerdown', surClic);
    };
  }, [ouvert, envoyer]);

  useEffect(() => {
    if (ouvert || !etat.focusBouton) return;
    racine.current?.querySelector('button')?.focus();
  }, [ouvert, etat.focusBouton]);

  // Gardé dans la fenêtre : décalage horizontal depuis le bord gauche du bouton.
  useLayoutEffect(() => {
    if (!ouvert || !encadre.current || !racine.current) return;
    const largeur = encadre.current.offsetWidth;
    const gauche = racine.current.getBoundingClientRect().left;
    const fenetre = document.documentElement.clientWidth;
    const voulu = Math.min(Math.max(gauche, 8), Math.max(8, fenetre - largeur - 8));
    setDecalage(voulu - gauche);
  }, [ouvert]);

  return (
    <div ref={racine} className="relative">
      <Button
        variante="secondaire"
        aria-label={t('Aide : {0}', titre)}
        aria-expanded={ouvert}
        aria-controls={ouvert ? id : undefined}
        onClick={() => envoyer({ type: 'basculer', onglet })}
      >
        ?
      </Button>
      {ouvert && (
        <div
          ref={encadre}
          id={id}
          role="group"
          aria-labelledby={`titre-${id}`}
          style={{ left: decalage }}
          className="absolute top-full z-20 mt-1 flex w-80 max-w-[calc(100vw-1rem)] flex-col gap-1 rounded-ui border border-bordure bg-surface p-3 shadow-ui"
        >
          <p id={`titre-${id}`} className="font-semibold text-texte">
            {titre}
          </p>
          <p className="text-texte-fort">{texte}</p>
        </div>
      )}
    </div>
  );
}
