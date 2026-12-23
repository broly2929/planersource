import { messageServeur, t } from '../langue';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { Button } from '../components/Button';
import { Case } from '../components/Case';
import { Chargement } from '../components/Etat';
import { Notification } from '../components/Notification';
import type { ReglageControleur } from '../monReglageControleur';

/**
 * Section « Contrôle de gestion » du dialogue « Modifier l'utilisateur » d'un contrôleur de gestion (D-513, SPEC §2
 * « lecture de tout », points 5 et 7) : la case « Peut enregistrer des bilans » ; « Enregistrer le réglage » envoie le
 * PUT tout de suite, comme les taux.
 */
export function SectionReglageControleur({ utilisateurId }: { utilisateurId: number | string }) {
  const [lecture, setLecture] = useState<'chargement' | 'erreur' | 'ok'>('chargement');
  const [arretes, setArretes] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const adresse = `/api/utilisateurs/${utilisateurId}/reglage-controleur`;

  useEffect(() => {
    const abandon = new AbortController();
    api<ReglageControleur>(adresse, { signal: abandon.signal })
      .then((reglage) => {
        setArretes(reglage.peut_enregistrer_arretes);
        setLecture('ok');
      })
      .catch(() => {
        if (!abandon.signal.aborted) setLecture('erreur');
      });
    return () => abandon.abort();
  }, [adresse]);

  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api(adresse, {
        method: 'PUT',
        body: { peut_enregistrer_arretes: arretes },
      });
      setRetour({ type: 'succes', texte: t('Réglage enregistré.') });
    } catch (err) {
      const texte =
        err instanceof ApiError && err.erreur
          ? messageServeur(err.erreur)
          : t('Enregistrement impossible.');
      setRetour({ type: 'erreur', texte });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="border-t border-bordure pt-4">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 font-semibold text-texte">{t('Contrôle de gestion')}</legend>
        {lecture === 'chargement' && <Chargement libelle={t('Chargement du réglage…')} />}
        {lecture === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger le réglage.')}</Notification>
        )}
        {lecture === 'ok' && (
          <>
            <p className="text-petit text-texte-aide">
              {t('Lit tous les projets, les coûts et les taux. Ne modifie rien.')}
            </p>
            <Case
              label={t('Peut enregistrer des bilans')}
              checked={arretes}
              onChange={(e) => {
                setRetour(null);
                setArretes(e.target.checked);
              }}
            />
            <div>
              <Button variante="secondaire" onClick={() => void enregistrer()} enCours={enCours}>
                {t('Enregistrer le réglage')}
              </Button>
            </div>
            <div aria-live="polite">
              {retour && <Notification type={retour.type}>{retour.texte}</Notification>}
            </div>
          </>
        )}
      </fieldset>
    </div>
  );
}
