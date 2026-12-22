import { t } from '../langue';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  COULEURS_DEFAUT,
  estCouleurHexa,
  THEMES,
  ZONES_COULEUR,
  type Couleurs,
  type ZoneCouleur,
} from '@planersource/engine';
import { api } from '../api';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Field } from '../components/Field';
import { messagesContraste, variablesCouleurs } from '../couleurs';
import {
  actionClavier,
  annuler,
  creerHistorique,
  etape,
  retablir,
  vider,
} from '../historiqueCouleurs';
import { Rubrique, texteRefus, type Retour } from './RubriqueParametres';

// Rubrique « Couleurs » de l'écran « Paramètres » (SPEC §8 « Paramètres (param, D-374) » point 6, lot param-2, D-378) :
// six zones, aperçu en direct sans enregistrement, thèmes prêts, vérification de contraste en direct.

const LIBELLES: Record<ZoneCouleur, string> = {
  barre_laterale: t('Barre latérale'),
  barre_active: t('Élément actif de la barre latérale'),
  bandeau_titre: t('Bandeau de titre'),
  accent: t('Accent (boutons, liens)'),
  barres_gantt: t('Barres du Gantt'),
  lignes_groupe: t('Lignes de groupe du Gantt'),
};

/** Saisie : les six zones et la teinte du centre (chaîne vide = aucune teinte). */
type Saisie = Record<ZoneCouleur, string> & { teinte_centre: string };

const versSaisie = (c: Couleurs): Saisie => ({ ...c, teinte_centre: c.teinte_centre ?? '' });

/** Instantané normalisé (majuscules) d'une saisie, pour l'historique. */
const normaliser = (s: Saisie): Saisie =>
  Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.toUpperCase()])) as Saisie;

/**
 * Sélecteur de couleur natif. `onChange` de React suit chaque événement `input` (aperçu en direct pendant le glissement) ;
 * l'événement `change` natif, une fois par glissement, valide l'étape de l'historique (SPEC §8 point 6, D-393).
 */
function SelecteurCouleur({
  label,
  valeur,
  surSaisie,
  surValide,
}: {
  label: string;
  valeur: string;
  surSaisie: (v: string) => void;
  surValide: (v: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const valide = useRef(surValide);
  valide.current = surValide;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const surChange = () => valide.current(el.value.toUpperCase());
    el.addEventListener('change', surChange);
    return () => el.removeEventListener('change', surChange);
  }, []);
  return (
    <input
      ref={ref}
      type="color"
      aria-label={label}
      value={valeur}
      onChange={(e) => surSaisie(e.target.value.toUpperCase())}
      className="mt-5 h-8 w-10 shrink-0 cursor-pointer rounded-ui border border-bordure-forte bg-surface p-0.5"
    />
  );
}

/** Aperçu : maquette réduite aux couleurs saisies ; les variables sont celles de la SPEC, posées sur la maquette seule. */
function Apercu({ couleurs }: { couleurs: Couleurs }) {
  return (
    <div
      role="group"
      aria-label={t('Aperçu des couleurs')}
      style={variablesCouleurs(couleurs) as CSSProperties}
      data-apercu="fond-page"
      className="flex h-52 overflow-hidden rounded-ui border border-bordure bg-fond text-petit"
    >
      <div
        data-apercu="barre-laterale"
        className="flex w-36 shrink-0 flex-col gap-1 border-r border-bordure bg-barre-laterale p-2 text-texte-barre-laterale"
      >
        <span className="px-2 py-1 font-semibold">PlanerSource</span>
        <span className="rounded-ui px-2 py-1">{t('Accueil')}</span>
        <span
          data-apercu="barre-active"
          className="rounded-ui bg-barre-active px-2 py-1 font-semibold text-texte-barre-active"
        >
          {t('Projets')}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          data-apercu="bandeau-titre"
          className="flex items-center justify-between gap-2 border-b border-bordure bg-bandeau-titre px-3 py-2 text-texte-bandeau-titre"
        >
          <span className="truncate font-semibold">{t('Titre de la page')}</span>
          <span
            data-apercu="bouton"
            className="shrink-0 rounded-ui bg-accent px-2 py-1 font-semibold text-texte-accent"
          >
            {t('Bouton')}
          </span>
        </div>
        <div className="flex flex-col gap-1 p-2">
          <div
            data-apercu="cadre"
            className="flex flex-col overflow-hidden rounded-ui border border-bordure bg-surface"
          >
            <div
              data-apercu="entete-tableau"
              className="flex justify-between bg-surface-entete px-2 py-1 font-semibold text-texte-second"
            >
              <span>{t('Projet')}</span>
              <span className="text-texte-discret">{t('Écart')}</span>
            </div>
            <div className="flex items-center justify-between px-2 py-1 text-texte">
              <span data-apercu="lien" className="text-accent underline">
                {t('Lien vers un projet')}
              </span>
              <span className="text-flag">{t('Retard')}</span>
            </div>
          </div>
          <div data-apercu="ligne-groupe" className="flex h-6 items-center bg-ligne-groupe px-1">
            <div data-apercu="barre-projet" className="h-1.5 w-2/3 bg-barre-gantt" />
          </div>
          <div className="flex h-6 items-center px-1">
            <div
              data-apercu="barre-activite"
              className="h-3 w-1/2 border border-barre-gantt bg-barre-gantt-fond"
            >
              <div className="h-full w-1/2 bg-barre-gantt" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CouleursRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  /** Couleurs enregistrées ; null = défaut (rendu actuel). */
  courant: Couleurs | null;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const base: Couleurs = courant ?? COULEURS_DEFAUT;
  const [saisie, setSaisie] = useState<Saisie>(versSaisie(base));
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  // Annuler et rétablir (D-393) : pile en mémoire du composant, perdue en quittant l'écran.
  const racine = useRef<HTMLDivElement>(null);
  const champsTexte = () => [
    ...(racine.current?.querySelectorAll<HTMLInputElement>('input:not([type="color"])') ?? []),
  ];
  const hist = useRef(creerHistorique<Saisie>(normaliser(versSaisie(base))));

  // Après un enregistrement ou un rétablissement : les champs reprennent les couleurs enregistrées.
  const cle = JSON.stringify(courant);
  useEffect(() => {
    setSaisie(versSaisie(courant ?? COULEURS_DEFAUT));
  }, [cle]);

  const teinteValide = saisie.teinte_centre === '' || estCouleurHexa(saisie.teinte_centre);
  const valides = ZONES_COULEUR.every((z) => estCouleurHexa(saisie[z])) && teinteValide;
  // Couleurs de l'aperçu et des règles : la saisie valide, sinon la couleur enregistrée de la zone (teinte : rien si
  // la saisie est vide, l'enregistrée si la saisie est invalide).
  const zones = Object.fromEntries(
    ZONES_COULEUR.map((z) => [z, estCouleurHexa(saisie[z]) ? saisie[z].toUpperCase() : base[z]]),
  ) as Couleurs;
  const teinte = teinteValide ? saisie.teinte_centre.toUpperCase() : (base.teinte_centre ?? '');
  const effectives: Couleurs = teinte ? { ...zones, teinte_centre: teinte } : zones;
  const modifie =
    ZONES_COULEUR.some((z) => saisie[z].toUpperCase() !== base[z]) ||
    saisie.teinte_centre.toUpperCase() !== (base.teinte_centre ?? '');
  const messages = valides ? messagesContraste(effectives) : [];
  useEffect(() => surModifie(modifie), [modifie, surModifie]);

  const regler = (zone: ZoneCouleur | 'teinte_centre', valeur: string, valider = true) => {
    setSaisie((s) => ({ ...s, [zone]: valeur }));
    setRetour(null);
    if (valider) validerZone(zone, valeur);
  };
  /** Une étape quand la valeur est un `#RRGGBB` valide (vide admis pour la teinte) et diffère de la précédente. */
  const validerZone = (zone: ZoneCouleur | 'teinte_centre', valeur: string) => {
    const valide = estCouleurHexa(valeur) || (zone === 'teinte_centre' && valeur === '');
    hist.current = etape(
      hist.current,
      { ...hist.current.engage, [zone]: valeur.toUpperCase() },
      valide,
    );
  };
  const appliquerTheme = (c: Couleurs) => {
    const s = versSaisie(c);
    setSaisie(s);
    setRetour(null);
    hist.current = etape(hist.current, normaliser(s), true);
  };
  // Hors de la rubrique, sans champ en édition : Ctrl+Z ne doit rien défaire. Chromium appliquerait sinon l'annulation
  // native au dernier champ modifié, même sans focus (D-393, aucun effet hors de la rubrique).
  useEffect(() => {
    const surDocument = (e: globalThis.KeyboardEvent) => {
      if (!actionClavier(e)) return;
      if (
        e.target instanceof Element &&
        e.target.closest('input, textarea, select, [contenteditable]')
      )
        return;
      e.preventDefault();
    };
    document.addEventListener('keydown', surDocument);
    return () => document.removeEventListener('keydown', surDocument);
  }, []);
  const surTouche = (e: KeyboardEvent<HTMLDivElement>) => {
    const action = actionClavier(e);
    if (!action) return;
    e.preventDefault();
    const r = action === 'annuler' ? annuler(hist.current) : retablir(hist.current);
    if (!r) return;
    hist.current = r.historique;
    setSaisie(r.valeur);
    setRetour(null);
  };

  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api('/api/parametres', { method: 'PATCH', body: { couleurs: effectives } });
      await surChangement();
      hist.current = vider(hist.current, normaliser(versSaisie(effectives)));
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <>
      {/* Ctrl+Z, Ctrl+Y et Ctrl+Maj+Z : actifs quand le focus est dans la rubrique (champs compris), sans effet ailleurs. */}
      <div ref={racine} onKeyDown={surTouche}>
        <Rubrique
          titre={t('Couleurs')}
          retour={retour}
          enCours={enCours}
          onSoumettre={() => void enregistrer()}
          inactif={!modifie || !valides || messages.length > 0}
        >
          <div
            role="group"
            aria-label={t('Thèmes prêts')}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-petit text-texte-aide">{t('Thèmes prêts')}</span>
            {THEMES.map((t) => (
              <Button key={t.nom} variante="secondaire" onClick={() => appliquerTheme(t.couleurs)}>
                {t.nom}
              </Button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {ZONES_COULEUR.map((zone) => {
              const valide = estCouleurHexa(saisie[zone]);
              return (
                <div key={zone} className="flex items-start gap-2">
                  <Field
                    className="min-w-0 flex-1"
                    label={LIBELLES[zone]}
                    value={saisie[zone]}
                    maxLength={7}
                    spellCheck={false}
                    autoComplete="off"
                    {...(valide ? {} : { erreur: t('Format attendu : #RRGGBB.') })}
                    onChange={(e) => regler(zone, e.target.value.trim())}
                  />
                  <SelecteurCouleur
                    label={t('{0} (sélecteur)', LIBELLES[zone])}
                    valeur={(valide ? saisie[zone] : base[zone]).toLowerCase()}
                    surSaisie={(v) => regler(zone, v, false)}
                    surValide={(v) => validerZone(zone, v)}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-start gap-2 sm:max-w-sm">
              <Field
                className="min-w-0 flex-1"
                label={t('Teinte du centre')}
                value={saisie.teinte_centre}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                placeholder={t('Aucune')}
                {...(teinteValide ? {} : { erreur: t('Format attendu : #RRGGBB.') })}
                onChange={(e) => regler('teinte_centre', e.target.value.trim())}
              />
              <SelecteurCouleur
                label={t('Teinte du centre (sélecteur)')}
                valeur={(estCouleurHexa(saisie.teinte_centre)
                  ? saisie.teinte_centre
                  : COULEURS_DEFAUT.barre_laterale
                ).toLowerCase()}
                surSaisie={(v) => regler('teinte_centre', v, false)}
                surValide={(v) => validerZone('teinte_centre', v)}
              />
            </div>
            <div>
              <Button
                variante="secondaire"
                disabled={saisie.teinte_centre === ''}
                onClick={() => {
                  regler('teinte_centre', '');
                  // Le bouton devient inactif : le focus reste dans la rubrique, Ctrl+Z continue d'y agir.
                  champsTexte().at(-1)?.focus();
                }}
              >
                {t('Aucune teinte')}
              </Button>
            </div>
          </div>
          {messages.length > 0 && (
            <ul
              aria-label={t('Contrastes insuffisants')}
              className="flex flex-col gap-1 rounded-ui border border-danger bg-danger-bg p-2 text-danger"
            >
              {messages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-1">
            <span className="text-petit text-texte-aide">{t('Aperçu')}</span>
            <Apercu couleurs={effectives} />
          </div>
          {courant !== null && (
            <div>
              <Button variante="secondaire" onClick={() => setConfirmer(true)}>
                {t('Rétablir les couleurs par défaut')}
              </Button>
            </div>
          )}
        </Rubrique>
      </div>
      {confirmer && (
        <Confirmation
          titre={t('Rétablir les couleurs par défaut ?')}
          description={t(
            'Les couleurs choisies seront retirées : l’application reprend son apparence d’origine.',
          )}
          libelleConfirmer={t('Rétablir')}
          variante="primaire"
          action={() => api('/api/parametres', { method: 'PATCH', body: { couleurs: null } })}
          messageErreur={texteRefus}
          onSucces={() => {
            setConfirmer(false);
            // Enregistré (null) : la saisie d'avant reste dans la pile, Ctrl+Z la remet comme modification non enregistrée.
            hist.current = {
              passe: [...hist.current.passe, hist.current.engage],
              futur: [],
              engage: normaliser(versSaisie(COULEURS_DEFAUT)),
            };
            void surChangement().then(() =>
              setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') }),
            );
          }}
          focusRetour={() => champsTexte()[0] ?? null}
          onAnnuler={() => setConfirmer(false)}
        />
      )}
    </>
  );
}
