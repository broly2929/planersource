import { t } from '../../langue';
import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { api } from '../../api';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import type { LienExterne } from '../../gantt/reperes';
import { candidatsDependance, type LigneArbo, type OptionListe } from '../../saisieActivites';
import { libelleType, SelectTypeDependance } from '../../typesDependance';
import { messageErreur, useListe } from './commun';
import { FormulaireModifDependance } from './FormulairesEdition';

interface Dep {
  id: number;
  predecesseur_id: number;
  successeur_id: number;
  type: string;
  delai: number;
  /** Lien vers un autre projet (D-305) : l'autre extrémité n'est pas dans la liste de ce projet. */
  externe?: LienExterne;
}
interface ProjetListe {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  clos?: boolean;
}
type Sens = 'predecesseur' | 'successeur';

/** État des dépendances d'une activité, partagé par les sections (dans le formulaire) et les dialogues (hors formulaire). */
export function useDependancesActivite(
  projetId: number,
  activiteId: number,
  lignes: LigneArbo[] | null,
  onChangement: () => void,
  /** Parent choisi dans le dialogue et non enregistré (D-311) : exclu des candidats avec ses ancêtres. */
  parentChoisi?: number | null,
) {
  const [liste, recharger] = useListe<Dep[]>(`/api/projets/${projetId}/dependances`);
  const [edition, setEdition] = useState<Dep | null>(null);
  const [suppression, setSuppression] = useState<Dep | null>(null);
  const [externes, rechargerExternes] = useListe<{ liens_externes: LienExterne[] }>(
    `/api/projets/${projetId}/liens-externes`,
  );
  const [projets] = useListe<ProjetListe[]>('/api/projets');
  const [modeles] = useListe<ProjetListe[]>('/api/modeles');
  const toutes = liste.statut === 'ok' ? liste.donnees : [];
  const nom = (id: number) => lignes?.find((l) => l.id === id)?.nom ?? '…';
  const apres = () => {
    recharger();
    rechargerExternes();
    onChangement();
  };
  // Prédécesseurs d'un autre projet : liens « après » portés par cette activité.
  const predecesseursExternes: Dep[] =
    externes.statut === 'ok'
      ? externes.donnees.liens_externes
          .filter((l) => l.sens === 'apres' && l.element_id === activiteId)
          .map((l) => ({
            id: l.id,
            predecesseur_id: l.autre?.element_id ?? 0,
            successeur_id: activiteId,
            type: l.type,
            delai: l.delai,
            externe: l,
          }))
      : [];
  const nomLien = (d: Dep) =>
    t(
      'la dépendance {0} → {1}',
      d.externe ? (d.externe.autre?.nom ?? t('un autre projet')) : nom(d.predecesseur_id),
      nom(d.successeur_id),
    );
  const optionsProjets = optionsProjetsDependance(
    projetId,
    projets.statut === 'ok' ? projets.donnees : [],
    modeles.statut === 'ok' ? modeles.donnees : [],
  );
  return {
    activiteId,
    projetId,
    lignes,
    parentChoisi,
    predecesseurs: toutes.filter((d) => d.successeur_id === activiteId),
    successeurs: toutes.filter((d) => d.predecesseur_id === activiteId),
    predecesseursExternes,
    optionsProjets,
    nomProjet: (id: number) =>
      [
        ...(projets.statut === 'ok' ? projets.donnees : []),
        ...(modeles.statut === 'ok' ? modeles.donnees : []),
      ].find((p) => p.id === id)?.nom,
    nomLien,
    nom,
    apres,
    edition,
    setEdition,
    suppression,
    setSuppression,
  };
}
/**
 * Liste « Projet » (SPEC §6 « Saisie des activités » 2) : le projet courant, puis les autres projets lisibles
 * hors modèles, hors clos et hors sous-projets d'un projet clos, par code. Courant modèle ou clos : lui seul.
 */
function optionsProjetsDependance(
  courantId: number,
  projets: ProjetListe[],
  modeles: ProjetListe[],
): OptionListe[] {
  const libelle = (p: ProjetListe) => ({ value: String(p.id), label: `${p.code} — ${p.nom}` });
  const parId = new Map(projets.map((p) => [p.id, p]));
  const sousClos = (p: ProjetListe): boolean => {
    for (
      let c: ProjetListe | undefined = p;
      c;
      c = c.parent_id ? parId.get(c.parent_id) : undefined
    ) {
      if (c.clos) return true;
    }
    return false;
  };
  const courant = parId.get(courantId) ?? modeles.find((m) => m.id === courantId);
  const exclu = !courant || !parId.has(courantId) || sousClos(courant);
  const autres = exclu ? [] : projets.filter((p) => p.id === courantId || !sousClos(p));
  const liste = exclu ? (courant ? [courant] : []) : autres;
  if (liste.length === 0) return [{ value: String(courantId), label: t('Projet courant') }];
  return [...liste].sort((a, b) => a.code.localeCompare(b.code)).map(libelle);
}

export type DependancesCtl = ReturnType<typeof useDependancesActivite>;

/** Ligne d'une dépendance : élément de l'autre extrémité, type, délai ; boutons seulement si modifiable. */
function Rangee({
  ctl,
  d,
  nomAutre,
  modifiable,
}: {
  ctl: DependancesCtl;
  d: Dep;
  nomAutre: string;
  modifiable: boolean;
}) {
  const nomDep = ctl.nomLien(d);
  return (
    <li className="flex items-center justify-between gap-2">
      <span className="min-w-0 break-words">
        {nomAutre} · {libelleType(d.type)} {t('· délai')} {d.delai}
      </span>
      {modifiable && (
        <span className="flex gap-1">
          <BoutonIcone
            libelle={t('Modifier {0}', nomDep)}
            icone={Pencil}
            onClick={() => ctl.setEdition(d)}
          />
          <BoutonIcone
            libelle={t('Supprimer {0}', nomDep)}
            icone={Trash2}
            onClick={() => ctl.setSuppression(d)}
          />
        </span>
      )}
    </li>
  );
}

/** Prédécesseurs d'un même autre projet : région « <nom> (<code>) », « Autre projet » si masqué (D-305). */
function GroupeExterne({ ctl, liste }: { ctl: DependancesCtl; liste: Dep[] }) {
  const idTitre = useId();
  const autre = liste[0]!.externe?.autre ?? null;
  return (
    <section aria-labelledby={idTitre} className="flex flex-col gap-1">
      <h4 id={idTitre} className="font-semibold text-texte text-petit">
        {autre
          ? `${ctl.nomProjet(autre.projet_id) ?? autre.projet_code} (${autre.projet_code})`
          : t('Autre projet')}
      </h4>
      <ul className="flex flex-col gap-1">
        {liste.map((d) => (
          <Rangee
            key={d.id}
            ctl={ctl}
            d={d}
            nomAutre={d.externe?.autre?.nom ?? t('Autre projet')}
            modifiable={d.externe?.peut_modifier === true}
          />
        ))}
      </ul>
    </section>
  );
}

function Section({ ctl, sens }: { ctl: DependancesCtl; sens: Sens }) {
  const pred = sens === 'predecesseur';
  const titre = pred ? t('Prédécesseurs') : t('Successeurs');
  const idTitre = useId();
  const [autre, setAutre] = useState('');
  const [type, setType] = useState('FD');
  const [delai, setDelai] = useState('0');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const rangees = pred ? ctl.predecesseurs : ctl.successeurs;
  const externes = pred ? ctl.predecesseursExternes : [];
  // Projet du prédécesseur à ajouter : le projet courant par défaut ('' tant qu'aucun autre n'est choisi).
  const [projet, setProjet] = useState('');
  const [lignesAutre, setLignesAutre] = useState<LigneArbo[] | null>(null);
  const autreProjet = projet !== '' && projet !== String(ctl.projetId);
  useEffect(() => {
    setLignesAutre(null);
    if (!autreProjet) return;
    let actuel = true;
    api<LigneArbo[]>(`/api/projets/${projet}/planning`)
      .then((l) => actuel && setLignesAutre(l))
      .catch(() => actuel && setLignesAutre([]));
    return () => {
      actuel = false;
    };
  }, [projet, autreProjet]);
  const candidats = autreProjet
    ? (lignesAutre ?? []).map((l) => ({ value: String(l.id), label: `${l.wbs} ${l.nom}` }))
    : ctl.lignes
      ? candidatsDependance(ctl.lignes, ctl.activiteId, ctl.parentChoisi)
      : [];
  // D-312 : un élément choisi puis exclu des candidats (parent changé, autre projet choisi) est désélectionné.
  const retenu = candidats.some((c) => c.value === autre);
  useEffect(() => {
    if (autre !== '' && !retenu) setAutre('');
  }, [autre, retenu]);
  const options = [{ value: '', label: t('Choisir un élément') }, ...candidats];
  const groupesMap = new Map<number, Dep[]>();
  for (const d of externes) {
    const cle = d.externe?.autre?.projet_id ?? 0;
    groupesMap.set(cle, [...(groupesMap.get(cle) ?? []), d]);
  }
  const groupes = [...groupesMap];

  const ajouter = async () => {
    if (autre === '') {
      setErreur(t('Choisissez un élément.'));
      return;
    }
    setErreur(null);
    setEnCours(true);
    try {
      await api(`/api/projets/${ctl.projetId}/dependances`, {
        method: 'POST',
        body: {
          predecesseur_id: pred ? Number(autre) : ctl.activiteId,
          successeur_id: pred ? ctl.activiteId : Number(autre),
          type,
          delai: Number(delai),
        },
      });
      setAutre('');
      setType('FD');
      setDelai('0');
      ctl.apres();
    } catch (err) {
      setErreur(messageErreur(err, t('Cette dépendance existe déjà.'), 'element'));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <section aria-labelledby={idTitre} className="flex flex-col gap-2 border-t border-bordure pt-4">
      <h3 id={idTitre} className="font-semibold text-texte">
        {titre}
      </h3>
      {rangees.length === 0 && externes.length === 0 ? (
        <p className="text-petit text-texte-aide">
          {t('Aucun')} {pred ? t('prédécesseur') : t('successeur')}.
        </p>
      ) : (
        <>
          {rangees.length > 0 && (
            <ul className="flex flex-col gap-1">
              {rangees.map((d) => (
                <Rangee
                  key={d.id}
                  ctl={ctl}
                  d={d}
                  nomAutre={ctl.nom(pred ? d.predecesseur_id : d.successeur_id)}
                  modifiable
                />
              ))}
            </ul>
          )}
          {groupes.map(([cle, liste]) => (
            <GroupeExterne key={cle} ctl={ctl} liste={liste} />
          ))}
        </>
      )}
      <div
        className="flex flex-col gap-2 rounded-ui border border-bordure bg-surface-alt p-3"
        onKeyDown={(e) => {
          // Entrée dans un champ d'ajout : ajoute la dépendance, n'envoie pas le formulaire de l'activité.
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            void ajouter();
          }
        }}
      >
        {pred && (
          <Select
            label={t('Projet')}
            value={projet === '' ? String(ctl.projetId) : projet}
            onChange={(e) => {
              setProjet(e.target.value);
              setAutre('');
            }}
            options={ctl.optionsProjets}
          />
        )}
        <Select
          label={t('{0} à ajouter', pred ? t('Prédécesseur') : t('Successeur'))}
          value={autre}
          onChange={(e) => setAutre(e.target.value)}
          options={options}
        />
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <SelectTypeDependance valeur={type} onChange={setType} />
          </div>
          <Field
            className="w-44 shrink-0"
            label={t('Délai (j)')}
            aide={t('Effet sur le planning : oui (jours ouvrés).')}
            type="number"
            step="1"
            value={delai}
            onChange={(e) => setDelai(e.target.value)}
          />
        </div>
        <div>
          <Button variante="secondaire" onClick={() => void ajouter()} enCours={enCours}>
            {t('Ajouter un {0}', pred ? t('prédécesseur') : t('successeur'))}
          </Button>
        </div>
      </div>
      {erreur && <Notification type="erreur">{erreur}</Notification>}
    </section>
  );
}

/** Sous-sections « Prédécesseurs » et « Successeurs » : à placer dans le formulaire de l'activité. */
export function SectionsDependances({ ctl }: { ctl: DependancesCtl }) {
  return (
    <>
      <Section ctl={ctl} sens="predecesseur" />
      <Section ctl={ctl} sens="successeur" />
    </>
  );
}

/** Dialogues de modification et de confirmation : à placer HORS du formulaire (les évènements remontent l'arbre React). */
export function DialoguesDependances({ ctl }: { ctl: DependancesCtl }) {
  return (
    <>
      {ctl.edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && ctl.setEdition(null)}
          titre={t('Modifier la dépendance')}
          description={t('Modifiez le type et le délai.')}
        >
          <FormulaireModifDependance
            id={ctl.edition.id}
            type={ctl.edition.type}
            delai={ctl.edition.delai}
            onSucces={() => {
              ctl.setEdition(null);
              ctl.apres();
            }}
            onAnnuler={() => ctl.setEdition(null)}
          />
        </Dialog>
      )}
      {ctl.suppression && (
        <Confirmation
          nom={ctl.nomLien(ctl.suppression)}
          action={() => api(`/api/dependances/${ctl.suppression!.id}`, { method: 'DELETE' })}
          onSucces={() => {
            ctl.setSuppression(null);
            ctl.apres();
          }}
          onAnnuler={() => ctl.setSuppression(null)}
        />
      )}
    </>
  );
}
