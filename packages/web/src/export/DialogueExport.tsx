import { t } from '../langue';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { ChampDate } from '../components/ChampDate';
import { Select } from '../components/Select';
import type { Equipe } from '../screens/Equipes';
import { adresseExportImputations, periodeExportValide, type EquipeExport } from './logique';

/** Dialogue « Exporter les imputations » (lot 6f, D-160 (6)) : le téléchargement ferme le dialogue. */
export function DialogueExport({
  du: duInitial,
  au: auInitial,
  onFermer,
}: {
  du: string;
  au: string;
  /** Fermeture (le parent rend le focus au bouton d'ouverture). */
  onFermer: () => void;
}) {
  const [du, setDu] = useState(duInitial);
  const [au, setAu] = useState(auInitial);
  const [equipe, setEquipe] = useState<EquipeExport>('toutes');
  const [equipes, setEquipes] = useState<Equipe[]>([]);

  useEffect(() => {
    api<Equipe[]>('/api/equipes')
      .then(setEquipes)
      .catch(() => setEquipes([]));
  }, []);

  const valide = periodeExportValide(du, au);

  const exporter = () => {
    const lien = document.createElement('a');
    lien.href = adresseExportImputations(du, au, equipe);
    lien.download = '';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    onFermer();
  };

  return (
    <Dialog
      sansGarde
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t('Exporter les imputations')}
      description={t('Fichier CSV des imputations de la période.')}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          <ChampDate
            label={t('Du')}
            min="2000-01-01"
            max="2099-12-31"
            value={du}
            aria-invalid={valide ? undefined : true}
            onChange={setDu}
          />
          <ChampDate
            label={t('Au')}
            min="2000-01-01"
            max="2099-12-31"
            value={au}
            {...(valide ? {} : { erreur: t('Période invalide.') })}
            onChange={setAu}
          />
        </div>
        <Select
          label={t('Équipe')}
          value={equipe === 'toutes' ? '' : String(equipe)}
          onChange={(e) => {
            const v = e.target.value;
            setEquipe(v === '' ? 'toutes' : v === 'aucune' ? 'aucune' : Number(v));
          }}
          options={[
            { value: '', label: t('Toutes') },
            { value: 'aucune', label: t('Sans équipe') },
            ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
          ]}
        />
        <div className="flex justify-end gap-2">
          <Button variante="secondaire" onClick={onFermer}>
            {t('Annuler')}
          </Button>
          <Button onClick={exporter} disabled={!valide}>
            {t('Exporter')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
