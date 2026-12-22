import { messageServeur, t } from '../langue';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { Button } from '../components/Button';
import { Case } from '../components/Case';
import { Chargement } from '../components/Etat';
import { Notification } from '../components/Notification';
import type { ProjetArbre } from '../projets/arbre';

interface Perimetre {
  projets: number[];
  peut_enregistrer_arretes: boolean;
}

type Lecture =
  { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; racines: ProjetArbre[] };

/**
 * Section « Périmètre » du dialogue « Modifier l'utilisateur » d'un contrôleur de gestion (D-434, SPEC §2 « Rôle
 * contrôleur de gestion, écrans », point 6) : une case par projet racine ordinaire, triés par code, et la case
 * « Peut enregistrer des bilans » ; « Enregistrer le périmètre » envoie le PUT tout de suite, comme les taux.
 */
export function SectionPerimetre({ utilisateurId }: { utilisateurId: number | string }) {
  const [lecture, setLecture] = useState<Lecture>({ statut: 'chargement' });
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [arretes, setArretes] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const adresse = `/api/utilisateurs/${utilisateurId}/perimetre`;

  useEffect(() => {
    const abandon = new AbortController();
    Promise.all([
      api<ProjetArbre[]>('/api/projets', { signal: abandon.signal }),
      api<Perimetre>(adresse, { signal: abandon.signal }),
    ])
      .then(([projets, perimetre]) => {
        const racines = projets
          .filter((p) => p.parent_id === null && !p.est_modele)
          .sort((a, b) => a.code.localeCompare(b.code));
        setCoches(new Set(perimetre.projets));
        setArretes(perimetre.peut_enregistrer_arretes);
        setLecture({ statut: 'ok', racines });
      })
      .catch(() => {
        if (!abandon.signal.aborted) setLecture({ statut: 'erreur' });
      });
    return () => abandon.abort();
  }, [adresse]);

  const basculer = (id: number, coche: boolean) => {
    setRetour(null);
    setCoches((c) => {
      const suite = new Set(c);
      if (coche) suite.add(id);
      else suite.delete(id);
      return suite;
    });
  };

  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api(adresse, {
        method: 'PUT',
        body: { projets: [...coches].sort((a, b) => a - b), peut_enregistrer_arretes: arretes },
      });
      setRetour({ type: 'succes', texte: t('Périmètre enregistré.') });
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
        <legend className="mb-2 font-semibold text-texte">{t('Périmètre')}</legend>
        {lecture.statut === 'chargement' && <Chargement libelle={t('Chargement du périmètre…')} />}
        {lecture.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger le périmètre.')}</Notification>
        )}
        {lecture.statut === 'ok' && (
          <>
            <p className="text-petit text-texte-aide">
              {t('Montants visibles sur les projets cochés et leurs sous-projets.')}
            </p>
            {lecture.racines.length === 0 && (
              <p className="text-petit text-texte-aide">{t('Aucun projet.')}</p>
            )}
            <div className="-m-1 flex max-h-64 flex-col gap-2 overflow-y-auto p-1">
              {lecture.racines.map((p) => (
                <Case
                  key={p.id}
                  label={`${p.code} — ${p.nom}`}
                  checked={coches.has(p.id)}
                  onChange={(e) => basculer(p.id, e.target.checked)}
                />
              ))}
            </div>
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
                {t('Enregistrer le périmètre')}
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
