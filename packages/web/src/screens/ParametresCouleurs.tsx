import { useEffect, useState, type CSSProperties } from 'react';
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
import { Rubrique, texteRefus, type Retour } from './RubriqueParametres';

// Rubrique « Couleurs » de l'écran « Paramètres » (SPEC §8 « Paramètres (param, D-374) » point 6, lot param-2, D-378) :
// six zones, aperçu en direct sans enregistrement, thèmes prêts, vérification de contraste en direct.

const LIBELLES: Record<ZoneCouleur, string> = {
  barre_laterale: 'Barre latérale',
  barre_active: 'Élément actif de la barre latérale',
  bandeau_titre: 'Bandeau de titre',
  accent: 'Accent (boutons, liens)',
  barres_gantt: 'Barres du Gantt',
  lignes_groupe: 'Lignes de groupe du Gantt',
};

type Saisie = Record<ZoneCouleur, string>;

/** Aperçu : maquette réduite aux couleurs saisies ; les variables sont celles de la SPEC, posées sur la maquette seule. */
function Apercu({ couleurs }: { couleurs: Couleurs }) {
  return (
    <div
      role="group"
      aria-label="Aperçu des couleurs"
      style={variablesCouleurs(couleurs) as CSSProperties}
      className="flex h-44 overflow-hidden rounded-ui border border-bordure bg-surface text-petit"
    >
      <div
        data-apercu="barre-laterale"
        className="flex w-36 shrink-0 flex-col gap-1 border-r border-bordure bg-barre-laterale p-2 text-texte-barre-laterale"
      >
        <span className="px-2 py-1 font-semibold">PlanerSource</span>
        <span className="rounded-ui px-2 py-1">Accueil</span>
        <span
          data-apercu="barre-active"
          className="rounded-ui bg-barre-active px-2 py-1 font-semibold text-texte-barre-active"
        >
          Projets
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          data-apercu="bandeau-titre"
          className="flex items-center justify-between gap-2 border-b border-bordure bg-bandeau-titre px-3 py-2 text-texte-bandeau-titre"
        >
          <span className="truncate font-semibold">Titre de la page</span>
          <span
            data-apercu="bouton"
            className="shrink-0 rounded-ui bg-accent px-2 py-1 font-semibold text-texte-accent"
          >
            Bouton
          </span>
        </div>
        <div className="flex flex-col gap-1 p-2">
          <span data-apercu="lien" className="text-accent underline">
            Lien vers un projet
          </span>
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
  const [saisie, setSaisie] = useState<Saisie>({ ...base });
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);

  // Après un enregistrement ou un rétablissement : les champs reprennent les couleurs enregistrées.
  const cle = JSON.stringify(courant);
  useEffect(() => {
    setSaisie({ ...(courant ?? COULEURS_DEFAUT) });
  }, [cle]);

  const valides = ZONES_COULEUR.every((z) => estCouleurHexa(saisie[z]));
  // Couleurs de l'aperçu et des règles : la saisie valide, sinon la couleur enregistrée de la zone.
  const effectives = Object.fromEntries(
    ZONES_COULEUR.map((z) => [z, estCouleurHexa(saisie[z]) ? saisie[z].toUpperCase() : base[z]]),
  ) as Couleurs;
  const modifie = ZONES_COULEUR.some((z) => saisie[z].toUpperCase() !== base[z]);
  const messages = valides ? messagesContraste(effectives) : [];
  useEffect(() => surModifie(modifie), [modifie, surModifie]);

  const regler = (zone: ZoneCouleur, valeur: string) => {
    setSaisie((s) => ({ ...s, [zone]: valeur }));
    setRetour(null);
  };

  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api('/api/parametres', { method: 'PATCH', body: { couleurs: effectives } });
      await surChangement();
      setRetour({ type: 'succes', texte: 'Paramètres enregistrés.' });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <>
      <Rubrique
        titre="Couleurs"
        retour={retour}
        enCours={enCours}
        onSoumettre={() => void enregistrer()}
        inactif={!modifie || !valides || messages.length > 0}
      >
        <div role="group" aria-label="Thèmes prêts" className="flex flex-wrap items-center gap-2">
          <span className="text-petit text-texte-aide">Thèmes prêts</span>
          {THEMES.map((t) => (
            <Button
              key={t.nom}
              variante="secondaire"
              onClick={() => {
                setSaisie({ ...t.couleurs });
                setRetour(null);
              }}
            >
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
                  {...(valide ? {} : { erreur: 'Format attendu : #RRGGBB.' })}
                  onChange={(e) => regler(zone, e.target.value.trim())}
                />
                <input
                  type="color"
                  aria-label={`${LIBELLES[zone]} (sélecteur)`}
                  value={(valide ? saisie[zone] : base[zone]).toLowerCase()}
                  onChange={(e) => regler(zone, e.target.value.toUpperCase())}
                  className="mt-5 h-8 w-10 shrink-0 cursor-pointer rounded-ui border border-bordure-forte bg-surface p-0.5"
                />
              </div>
            );
          })}
        </div>
        {messages.length > 0 && (
          <ul
            aria-label="Contrastes insuffisants"
            className="flex flex-col gap-1 rounded-ui border border-danger bg-danger-bg p-2 text-danger"
          >
            {messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-1">
          <span className="text-petit text-texte-aide">Aperçu</span>
          <Apercu couleurs={effectives} />
        </div>
        {courant !== null && (
          <div>
            <Button variante="secondaire" onClick={() => setConfirmer(true)}>
              Rétablir les couleurs par défaut
            </Button>
          </div>
        )}
      </Rubrique>
      {confirmer && (
        <Confirmation
          titre="Rétablir les couleurs par défaut ?"
          description="Les couleurs choisies seront retirées : l’application reprend son apparence d’origine."
          libelleConfirmer="Rétablir"
          variante="primaire"
          action={() => api('/api/parametres', { method: 'PATCH', body: { couleurs: null } })}
          messageErreur={texteRefus}
          onSucces={() => {
            setConfirmer(false);
            void surChangement().then(() =>
              setRetour({ type: 'succes', texte: 'Paramètres enregistrés.' }),
            );
          }}
          onAnnuler={() => setConfirmer(false)}
        />
      )}
    </>
  );
}
