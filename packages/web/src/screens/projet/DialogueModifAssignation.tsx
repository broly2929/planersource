import { t } from '../../langue';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { Dialog } from '../../components/Dialog';
import { Chargement } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { FormulaireModifAssignation, type ResteAssignation } from './FormulairesEdition';
import { messageErreur } from './commun';
import type { Enveloppe } from '../../enveloppe';
import type { ModeAuto } from '../../chargeTaux';

/**
 * Dialogue « Modifier l'assignation », commun au Planning et à la colonne Ressources du Gantt et de l'Accueil
 * (D-238) : même titre, même description, charge et taux préremplis. Case « Charge depuis le taux » si
 * l'activité est en REGUL (D-276) ; depuis le Gantt et l'Accueil (`projetId` sans `depuisTaux`), la valeur du
 * champ est lue par `GET /api/projets/:id/assignations` à l'ouverture (D-278, SPEC §4 point 23).
 */
export function DialogueModifAssignation({
  id,
  charge,
  taux,
  nomRessource,
  nomActivite,
  regul,
  autoPermise,
  depuisTaux,
  auto,
  modeAuto,
  projetId,
  reste,
  equipe,
  enveloppe,
  onSucces,
  onFermer,
}: {
  id: number;
  charge: number;
  taux: number;
  /** mode REGUL de l'activité et champ `charge_depuis_taux` de l'assignation (D-276) */
  regul?: boolean;
  /** mode REGUL de l'activité : case « Imputation automatique » (D-419) */
  autoPermise?: boolean;
  depuisTaux?: boolean;
  /** champ `imputation_auto` (D-418), fourni avec `depuisTaux`, sinon lu avec lui */
  auto?: boolean;
  /** champ `imputation_auto_mode` (D-423), fourni avec `depuisTaux`, sinon lu avec lui */
  modeAuto?: ModeAuto;
  /** projet de l'assignation : lecture de `charge_depuis_taux` quand il n'est pas fourni (D-278) */
  projetId?: number;
  /** onglet « Charge » du dialogue d'activité : réel et reste à faire liés (D-324) */
  reste?: ResteAssignation;
  /** activité « Charge d'équipe » (D-447 point 3) */
  equipe?: boolean;
  /** enveloppe au-dessus de l'activité : encart « Reste à détailler » (D-518 point 4) */
  enveloppe?: Enveloppe | null;
  nomRessource: string;
  nomActivite: string;
  onSucces: () => void;
  onFermer: () => void;
}) {
  const aLire = regul === true && depuisTaux === undefined && projetId !== undefined;
  const [lu, setLu] = useState<
    | { statut: 'chargement' }
    | { statut: 'ok'; depuisTaux: boolean; auto: boolean; mode: ModeAuto }
    | { statut: 'erreur'; texte: string }
  >(
    aLire
      ? { statut: 'chargement' }
      : {
          statut: 'ok',
          depuisTaux: depuisTaux ?? false,
          auto: auto ?? false,
          mode: modeAuto ?? 'taux',
        },
  );

  useEffect(() => {
    if (!aLire) return;
    let actif = true;
    api<
      {
        id: number;
        charge_depuis_taux?: boolean;
        imputation_auto?: boolean;
        imputation_auto_mode?: ModeAuto;
      }[]
    >(`/api/projets/${projetId}/assignations`)
      .then((liste) => {
        if (actif) {
          const a = liste.find((x) => x.id === id);
          setLu({
            statut: 'ok',
            depuisTaux: a?.charge_depuis_taux ?? false,
            auto: a?.imputation_auto ?? false,
            mode: a?.imputation_auto_mode ?? 'taux',
          });
        }
      })
      .catch((err: unknown) => {
        if (actif) setLu({ statut: 'erreur', texte: messageErreur(err) });
      });
    return () => {
      actif = false;
    };
  }, [aLire, projetId, id]);

  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t('Modifier l’assignation')}
      description={t('Modifiez la charge et le taux de {0} sur {1}.', nomRessource, nomActivite)}
    >
      {lu.statut === 'chargement' && <Chargement />}
      {lu.statut === 'erreur' && <Notification type="erreur">{lu.texte}</Notification>}
      {lu.statut === 'ok' && (
        <FormulaireModifAssignation
          id={id}
          charge={charge}
          taux={taux}
          {...(regul !== undefined ? { regul } : {})}
          {...(autoPermise !== undefined ? { autoPermise } : {})}
          depuisTaux={lu.depuisTaux}
          auto={lu.auto}
          modeAuto={lu.mode}
          reste={reste}
          enveloppe={enveloppe}
          {...(equipe !== undefined ? { equipe } : {})}
          onSucces={onSucces}
          onAnnuler={onFermer}
        />
      )}
    </Dialog>
  );
}
