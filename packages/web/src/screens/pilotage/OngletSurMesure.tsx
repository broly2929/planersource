import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DECOUPAGES,
  DIMENSIONS,
  GRAPHIQUES,
  MAX_COLONNES,
  MAX_DIMENSIONS,
  parametresDefinition,
  parJalons,
  titreColonne,
  titreDimension,
  titreValeur,
  VALEURS,
  type Decoupage,
  type Definition,
  type Dimension,
  type Graphique,
  type TableauSurMesure,
} from '../../../../api/src/charge/sur-mesure';
import { api, ApiError } from '../../api';
import { BoutonIcone } from '../../components/BoutonIcone';
import { ChampDate } from '../../components/ChampDate';
import { Chargement } from '../../components/Etat';
import { LienTelechargement } from '../../components/LienTelechargement';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { t, textesEcran } from '../../langue';
import { useLibelles } from '../../libelles';
import {
  ajouterDimension,
  avecDecoupage,
  avecGraphique,
  avecMaturites,
  deplacerDimension,
  EXEMPLES,
  memeDefinition,
  retirerDimension,
  type VueSurMesure,
} from '../../plan-de-charge/sur-mesure';
import { libelleProjet, type ProjetListe } from '../../projets/projetsOuverts';
import type { Equipe } from '../Equipes';
import { GestionVues } from './GestionVues';
import { MenuJalons } from './MenuJalons';
import { TableauSurMesureVue } from './TableauSurMesure';

const TITRES_DECOUPAGE: Record<Decoupage, string> = {
  aucun: t('Sans découpage'),
  mois: t('Par mois'),
  exercice: t('Par exercice'),
  projet: t('Par projet'),
  activite: t('Par activité'),
  jalon: t('Par jalon'),
  maturite: t('Par maturité'),
};

const TITRES_GRAPHIQUE: Record<Graphique, string> = {
  aires: t('Aires empilées'),
  histogramme: t('Histogramme empilé'),
};

type Lecture = TableauSurMesure & { date_lecture: string; nb_lignes: number };
type Etat =
  | { statut: 'chargement' }
  | { statut: 'erreur'; tropDeColonnes: boolean }
  | { statut: 'ok'; definition: Definition; tableau: Lecture };

/** Bornes facultatives : chacune de 2000-01 à 2099-12, « À » pas avant « De » (§12.8 point 7). */
const bornesValides = (de: string, a: string) =>
  [de, a].every((m) => m === '' || (m >= '2000-01' && m <= '2099-12')) &&
  (de === '' || a === '' || a >= de);

/** Définition sans les clés données (une clé facultative absente vaut « tout »). */
function sans(d: Definition, ...cles: ('periode' | 'debut' | 'fin' | 'equipe' | 'projet')[]) {
  const suite = { ...d };
  for (const c of cles) delete suite[c];
  return suite;
}

/**
 * Onglet « Sur mesure » de Pilotage (SPEC §12.8 point 10, D-508) : l'utilisateur compose son tableau dans des listes
 * fermées. La définition est dans l'adresse ; `onChange` l'y écrit. Lecture seule, hors vues enregistrées.
 */
export function OngletSurMesure({
  definition: d,
  exerciceDebut,
  onChange,
  aide,
}: {
  definition: Definition;
  exerciceDebut: number;
  onChange: (d: Definition) => void;
  aide: ReactNode;
}) {
  const libelles = useLibelles();
  const textes = textesEcran();
  const [projets, setProjets] = useState<ProjetListe[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  useEffect(() => {
    let courant = true;
    api<ProjetListe[]>('/api/projets')
      .then((l) => courant && setProjets(l))
      .catch(() => undefined);
    api<Equipe[]>('/api/equipes')
      .then((l) => courant && setEquipes(l))
      .catch(() => undefined);
    return () => {
      courant = false;
    };
  }, []);

  // Le graphique ne change pas la réponse : le choisir ne relit rien.
  const requete = parametresDefinition(avecGraphique(d, null));
  const [etat, setEtat] = useState<Etat>({ statut: 'chargement' });
  useEffect(() => {
    let courant = true;
    setEtat({ statut: 'chargement' });
    api<Lecture>(`/api/pilotage/sur-mesure?${requete}`)
      .then((tableau) => courant && setEtat({ statut: 'ok', definition: d, tableau }))
      .catch(
        (err: unknown) =>
          courant &&
          setEtat({
            statut: 'erreur',
            tropDeColonnes: err instanceof ApiError && err.code === 'trop_de_colonnes',
          }),
      );
    return () => {
      courant = false;
    };
    // `requete` résume la définition.
  }, [requete]);

  // « Personnalisée » sans borne ne s'écrit pas dans l'adresse : gardée ici tant que la définition n'a pas de période.
  const [perso, setPerso] = useState(false);
  const enPerso =
    d.periode === undefined && (perso || d.debut !== undefined || d.fin !== undefined);
  // Bornes saisies mais refusées (fin avant début) : rien ne change tant qu'elles ne sont pas valides.
  const [brouillon, setBrouillon] = useState<{ de: string; a: string } | null>(null);
  useEffect(() => setBrouillon(null), [requete]);
  const changerBornes = (de: string, a: string) => {
    setPerso(true);
    if (!bornesValides(de, a)) {
      setBrouillon({ de, a });
      return;
    }
    setBrouillon(null);
    onChange({
      ...sans(d, 'periode', 'debut', 'fin'),
      ...(de === '' ? {} : { debut: de }),
      ...(a === '' ? {} : { fin: a }),
    });
  };
  const changerPeriode = (v: string) => {
    setPerso(v === 'perso');
    if (v === 'perso' && d.periode === undefined) return;
    onChange({
      ...sans(d, 'periode', 'debut', 'fin'),
      ...(v === 'exercice' ? { periode: 'exercice' as const } : {}),
    });
  };

  const titre = (x: Dimension) => titreDimension(x, textes, libelles.code_imputation);
  const libres = DIMENSIONS.filter((x) => !d.lignes.includes(x));
  const lignes = (l: Dimension[]) => onChange({ ...d, lignes: l });
  // Le bouton pressé peut disparaître ou se désactiver : le focus passe à son voisin, sinon à « Ajouter une ligne ».
  const commandes = useRef<HTMLDivElement>(null);
  const geste = useRef<{ dimension: Dimension; ordre: string[] } | null>(null);
  const cleLignes = d.lignes.join(',');
  useEffect(() => {
    if (geste.current === null) return;
    const { dimension, ordre } = geste.current;
    geste.current = null;
    const cible = ordre
      .map((g) => commandes.current?.querySelector<HTMLElement>(`[data-geste="${dimension}:${g}"]`))
      .find((b) => b && !b.hasAttribute('disabled'));
    (cible ?? commandes.current?.querySelector<HTMLElement>('select'))?.focus();
  }, [cleLignes]);
  const deplacer = (x: Dimension, sens: -1 | 1) => {
    geste.current = {
      dimension: x,
      ordre: sens === -1 ? ['avancer', 'reculer'] : ['reculer', 'avancer'],
    };
    lignes(deplacerDimension(d.lignes, x, sens));
  };
  const retirer = (x: Dimension) => {
    geste.current = { dimension: x, ordre: [] };
    lignes(retirerDimension(d.lignes, x));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <GestionVues<VueSurMesure, Definition>
          url="/api/vues-sur-mesure"
          courant={d}
          contenuDe={(v) => v.definition}
          corps={(definition) => ({ definition })}
          estModifiee={(a, b) => !memeDefinition(a, b)}
          exemples={EXEMPLES.map((e) => ({
            id: e.id,
            nom: e.nom,
            contenu: e.definition,
          }))}
          description={t('Vue de l’onglet « Sur mesure », pour votre compte.')}
          aide={t('Lignes, valeur, découpage, période et filtres actuels.')}
          onAppliquer={(definition) => {
            setPerso(false);
            onChange(definition);
          }}
        />
        <LienTelechargement
          href={`/api/pilotage/sur-mesure/export?${requete}`}
          inactif={etat.statut === 'erreur' && etat.tropDeColonnes}
        >
          {t('Exporter CSV')}
        </LienTelechargement>
        {aide}
      </div>
      <div ref={commandes} className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="flex flex-col gap-1">
          <span id="libelle-lignes" className="font-semibold text-texte-fort">
            {t('Lignes')}
          </span>
          <ul aria-labelledby="libelle-lignes" className="flex flex-wrap gap-2">
            {d.lignes.map((x, i) => (
              <li
                key={x}
                className="flex h-8 items-center gap-1 rounded-ui border border-bordure-forte bg-surface pl-2"
              >
                <span className="pr-1 whitespace-nowrap text-texte">{titre(x)}</span>
                <BoutonIcone
                  serre
                  libelle={t('Avancer {0}', titre(x))}
                  icone={ChevronLeft}
                  disabled={i === 0}
                  data-geste={`${x}:avancer`}
                  onClick={() => deplacer(x, -1)}
                />
                <BoutonIcone
                  serre
                  libelle={t('Reculer {0}', titre(x))}
                  icone={ChevronRight}
                  disabled={i === d.lignes.length - 1}
                  data-geste={`${x}:reculer`}
                  onClick={() => deplacer(x, 1)}
                />
                <BoutonIcone
                  serre
                  className="mr-1"
                  libelle={t('Retirer {0}', titre(x))}
                  icone={X}
                  disabled={d.lignes.length === 1}
                  onClick={() => retirer(x)}
                />
              </li>
            ))}
          </ul>
        </div>
        <Select
          label={t('Ajouter une ligne')}
          value=""
          disabled={libres.length === 0 || d.lignes.length >= MAX_DIMENSIONS}
          onChange={(e) => {
            const x = libres.find((l) => l === e.target.value);
            if (x) lignes(ajouterDimension(d.lignes, x));
          }}
          options={[
            { value: '', label: t('Choisir…') },
            ...libres.map((x) => ({ value: x, label: titre(x) })),
          ]}
        />
        <Select
          label={t('Valeur')}
          value={d.valeur}
          onChange={(e) => {
            const valeur = VALEURS.find((v) => v === e.target.value);
            if (valeur) onChange({ ...d, valeur });
          }}
          options={VALEURS.map((v) => ({ value: v, label: titreValeur(v, textes) }))}
        />
        <Select
          label={t('Découpage')}
          value={d.colonnes}
          onChange={(e) => {
            const colonnes = DECOUPAGES.find((c) => c === e.target.value);
            if (colonnes) onChange(avecDecoupage(d, colonnes));
          }}
          options={DECOUPAGES.map((c) => ({ value: c, label: TITRES_DECOUPAGE[c] }))}
        />
        <Select
          label={t('Graphique')}
          value={d.graphique ?? ''}
          onChange={(e) =>
            onChange(avecGraphique(d, GRAPHIQUES.find((g) => g === e.target.value) ?? null))
          }
          options={[
            { value: '', label: t('Aucun graphique') },
            ...GRAPHIQUES.map((g) => ({ value: g, label: TITRES_GRAPHIQUE[g] })),
          ]}
        />
        {parJalons(d.colonnes) && (
          <MenuJalons
            projet={d.projet}
            choix={d.maturite ?? []}
            onChoix={(m) => onChange(avecMaturites(d, m))}
          />
        )}
        <Select
          label={t('Période')}
          value={d.periode ?? (enPerso ? 'perso' : 'tout')}
          onChange={(e) => changerPeriode(e.target.value)}
          options={[
            { value: 'tout', label: t('Toute la durée') },
            { value: 'exercice', label: t('Exercice en cours') },
            { value: 'perso', label: t('Personnalisée') },
          ]}
        />
        {enPerso && (
          <>
            <ChampDate
              label={t('De')}
              type="month"
              min="2000-01"
              max="2099-12"
              value={brouillon?.de ?? d.debut ?? ''}
              onChange={(v) => changerBornes(v, brouillon?.a ?? d.fin ?? '')}
            />
            <ChampDate
              label={t('À')}
              type="month"
              min="2000-01"
              max="2099-12"
              className="relative [&>p]:absolute [&>p]:top-full [&>p]:mt-1 [&>p]:whitespace-nowrap"
              value={brouillon?.a ?? d.fin ?? ''}
              {...(brouillon ? { erreur: t('Période invalide.') } : {})}
              onChange={(v) => changerBornes(brouillon?.de ?? d.debut ?? '', v)}
            />
          </>
        )}
        <Select
          label={t('Projet')}
          className="w-56 max-w-full"
          value={d.projet === undefined ? '' : String(d.projet)}
          onChange={(e) =>
            onChange({
              ...sans(d, 'projet'),
              ...(e.target.value === '' ? {} : { projet: Number(e.target.value) }),
            })
          }
          options={[
            { value: '', label: t('Tous') },
            ...(d.projet !== undefined && !projets.some((p) => p.id === d.projet)
              ? [{ value: String(d.projet), label: t('Projet {0}', d.projet) }]
              : []),
            ...[...projets]
              .sort((a, b) => a.code.localeCompare(b.code))
              .map((p) => ({ value: String(p.id), label: libelleProjet(p) })),
          ]}
        />
        <Select
          label={t('Équipe')}
          value={d.equipe === undefined ? '' : String(d.equipe)}
          onChange={(e) => {
            const v = e.target.value;
            onChange({
              ...sans(d, 'equipe'),
              ...(v === '' ? {} : { equipe: v === 'aucune' ? ('aucune' as const) : Number(v) }),
            });
          }}
          options={[
            { value: '', label: t('Toutes') },
            { value: 'aucune', label: t('Sans équipe') },
            ...(typeof d.equipe === 'number' && !equipes.some((e) => Number(e.id) === d.equipe)
              ? [{ value: String(d.equipe), label: t('Équipe {0}', d.equipe) }]
              : []),
            ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
          ]}
        />
      </div>
      {etat.statut === 'chargement' && <Chargement />}
      {etat.statut === 'erreur' && (
        <Notification type="erreur">
          {etat.tropDeColonnes
            ? t(
                'Trop de colonnes ({0} au plus) : réduisez la période ou choisissez un projet.',
                MAX_COLONNES,
              )
            : t('Impossible de charger le tableau.')}
        </Notification>
      )}
      {etat.statut === 'ok' && (
        <TableauSurMesureVue
          tableau={etat.tableau}
          definition={etat.definition}
          graphique={etat.definition.colonnes === d.colonnes ? d.graphique : undefined}
          titre={titre}
          titreColonne={(c) => titreColonne(c, etat.definition.colonnes, exerciceDebut, textes)}
        />
      )}
    </div>
  );
}
