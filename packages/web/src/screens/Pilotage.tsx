import * as Tabs from '@radix-ui/react-tabs';
import { TOUT_ABSENT, type CommandeTout } from './pilotage/tout-deplier';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Layout } from '../components/Layout';
import { LienTelechargement } from '../components/LienTelechargement';
import { Select } from '../components/Select';
import { aujourdhuiLocal } from '../imputations/logique';
import {
  adressePilotage,
  adresseExportTableau,
  parametresPilotage,
  type ParametresPilotage,
} from '../plan-de-charge/adresse';
import { ecrireColonnes, lireColonnes, retablirColonnes } from '../plan-de-charge/colonnes';
import {
  adressePlan,
  boutonsMois,
  decalerMois,
  moisDe,
  parametresPlan,
  type FiltreEquipe,
} from '../plan-de-charge/logique';
import { stockageNavigateur } from '../plan-de-charge/vue';
import { navigate, Redirect, useSearch } from '../router';
import type { Equipe } from './Equipes';
import { ONGLET } from './projet/commun';
import { TableauPilotage } from './pilotage/TableauPilotage';
import { MenuColonnesPilotage } from './pilotage/MenuColonnesPilotage';
import { OngletEcarts } from './pilotage/OngletEcarts';
import { BarreArretes } from './pilotage/OngletArretes';
import type { ResumeArrete } from '../../../api/src/charge/arrete-entrees';
import {
  colonnesProposees,
  type Affichage,
  type Regroupement,
} from '../../../api/src/charge/tableau';

const valeurEquipe = (e: FiltreEquipe): string => (e === 'toutes' ? '' : String(e));

/** Ancienne adresse /plan-de-charge (D-245) : redirige vers l'onglet « Plan de charge » en gardant les filtres. */
export function RedirectionPlanDeCharge() {
  const { debut, equipe } = parametresPlan(useSearch(), moisDe(aujourdhuiLocal()));
  return <Redirect to={adressePlan(debut, equipe)} />;
}

/**
 * Écran « Pilotage » (D-245, SPEC §12.5, §12.7) : onglets « Plan de charge » (tableau unique Charge | Coût, D-339) et
 * « Écarts » (D-325, ses propres filtres, hors adresse) ; filtres, bascule et regroupement dans l'adresse.
 */
export function Pilotage() {
  const { etat } = useAuth();
  const role = etat.statut === 'connecte' ? etat.user.role : null;
  const recherche = useSearch();
  const peutCout = role === 'administrateur' || role === 'chef_de_projet';
  const p = parametresPilotage(recherche, moisDe(aujourdhuiLocal()), peutCout);
  return (
    <Layout titre="Pilotage">
      <Redirect to={adressePilotage(p)} when={p.corrige} />
      {role === 'ressource' || p.corrige ? null : (
        <Contenu
          key={etat.statut === 'connecte' ? etat.user.id : 0}
          utilisateurId={etat.statut === 'connecte' ? etat.user.id : 0}
          p={p}
          peutCout={peutCout}
          administrateur={role === 'administrateur'}
        />
      )}
    </Layout>
  );
}

const BASCULE: { value: Affichage; label: string }[] = [
  { value: 'charge', label: 'Charge' },
  { value: 'cout', label: 'Coût' },
];

function Contenu({
  utilisateurId,
  p,
  peutCout,
  administrateur,
}: {
  utilisateurId: number | string;
  p: ParametresPilotage;
  peutCout: boolean;
  administrateur: boolean;
}) {
  const { onglet, debut, equipe, affichage, regroupement } = p;
  const surArretes = onglet === 'arretes';
  // Arrêtés (§12.7 point 13) : liste lue à l'ouverture de l'onglet ; arrêté absent ou inconnu : le plus récent.
  const [arretes, setArretes] = useState<ResumeArrete[] | null | 'erreur'>(null);
  const chargerArretes = useCallback(
    () =>
      api<ResumeArrete[]>('/api/arretes')
        .then((l) => {
          setArretes(l);
          return l;
        })
        .catch(() => {
          setArretes('erreur');
          return null;
        }),
    [],
  );
  useEffect(() => {
    if (surArretes) void chargerArretes();
  }, [surArretes, chargerArretes]);
  const courant = Array.isArray(arretes)
    ? (arretes.find((a) => a.id === p.arrete) ?? arretes[0] ?? null)
    : null;
  const idCourant = courant?.id ?? null;
  useEffect(() => {
    if (surArretes && Array.isArray(arretes) && idCourant !== p.arrete) {
      navigate(adressePilotage({ ...p, arrete: idCourant }), { replace: true });
    }
  }, [surArretes, arretes, idCourant, p]);
  const [tout, setTout] = useState<CommandeTout>(TOUT_ABSENT);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  // Colonnes choisies (§12.7 point 8) : gardées par compte et par regroupement dans le navigateur, hors de l'adresse.
  const [choix, setChoix] = useState<Record<Regroupement, string[]>>(() => ({
    ressource: lireColonnes(stockageNavigateur(), 'ressource', utilisateurId),
    projet: lireColonnes(stockageNavigateur(), 'projet', utilisateurId),
  }));
  const choisir = (colonnes: string[]) => {
    setChoix((c) => ({ ...c, [regroupement]: colonnes }));
    ecrireColonnes(stockageNavigateur(), regroupement, utilisateurId, colonnes);
  };
  const retablir = () => {
    retablirColonnes(stockageNavigateur(), regroupement, utilisateurId);
    setChoix((c) => ({ ...c, [regroupement]: lireColonnes(null, regroupement, utilisateurId) }));
  };
  useEffect(() => {
    api<Equipe[]>('/api/equipes')
      .then(setEquipes)
      .catch(() => setEquipes([]));
  }, []);

  const proposees = new Set(colonnesProposees(affichage, peutCout).map((c) => c.id));
  const affichees = choix[regroupement].filter((id) => proposees.has(id));
  const permis = boutonsMois(debut);
  const aller = (suite: Partial<ParametresPilotage>) =>
    navigate(adressePilotage({ ...p, ...suite }));

  return (
    <Tabs.Root
      value={onglet}
      onValueChange={(v) =>
        aller({
          onglet: v === 'ecarts' ? 'ecarts' : v === 'arretes' && peutCout ? 'arretes' : 'charge',
        })
      }
      className="flex min-w-0 flex-col gap-4"
    >
      <Tabs.List aria-label="Sections du pilotage" className="flex gap-2 border-b border-gray-200">
        <Tabs.Trigger value="charge" className={ONGLET}>
          Plan de charge
        </Tabs.Trigger>
        <Tabs.Trigger value="ecarts" className={ONGLET}>
          Écarts
        </Tabs.Trigger>
        {peutCout && (
          <Tabs.Trigger value="arretes" className={ONGLET}>
            Arrêtés
          </Tabs.Trigger>
        )}
      </Tabs.List>
      {surArretes && (
        <BarreArretes
          liste={arretes}
          courant={courant}
          administrateur={administrateur}
          onChoisir={(id) => aller({ arrete: id })}
          onEnregistre={(a) => {
            void chargerArretes().then(() => navigate(adressePilotage({ ...p, arrete: a.id })));
          }}
          onSupprime={() => void chargerArretes()}
        />
      )}
      {onglet !== 'ecarts' && (!surArretes || courant !== null) && (
        <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
          <Select
            label="Équipe"
            value={valeurEquipe(equipe)}
            onChange={(e) => {
              const v = e.target.value;
              aller({ equipe: v === '' ? 'toutes' : v === 'aucune' ? 'aucune' : Number(v) });
            }}
            options={[
              { value: '', label: 'Toutes' },
              { value: 'aucune', label: 'Sans équipe' },
              ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
            ]}
          />
          <Field
            label="Mois de départ"
            type="month"
            min="2000-01"
            max="2099-12"
            value={debut}
            onChange={(e) => {
              const v = e.target.value;
              if (parametresPlan(new URLSearchParams({ debut: v }), '').corrige) return;
              aller({ debut: v });
            }}
          />
          <Button
            variante="secondaire"
            className="px-2!"
            disabled={!permis.precedent}
            onClick={() => aller({ debut: decalerMois(debut, -1) })}
          >
            <ChevronLeft aria-hidden className="size-4" />
            Mois précédent
          </Button>
          <Button
            variante="secondaire"
            className="px-2!"
            disabled={!permis.suivant}
            onClick={() => aller({ debut: decalerMois(debut, 1) })}
          >
            Mois suivant
            <ChevronRight aria-hidden className="size-4" />
          </Button>
          {peutCout && (
            <div className="flex flex-col gap-1">
              <span id="libelle-affichage" className="font-semibold text-gray-800">
                Afficher
              </span>
              <div
                role="radiogroup"
                aria-labelledby="libelle-affichage"
                className="inline-flex h-8 overflow-hidden rounded-ui border border-gray-400 bg-white focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent"
              >
                {BASCULE.map((o) => (
                  <label
                    key={o.value}
                    className={`relative flex cursor-pointer items-center px-3 select-none ${affichage === o.value ? 'bg-accent text-white' : 'text-gray-900 hover:bg-gray-100'}`}
                  >
                    <input
                      type="radio"
                      name="affichage"
                      value={o.value}
                      checked={affichage === o.value}
                      onChange={() => aller({ affichage: o.value })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    {o.label}
                  </label>
                ))}
              </div>
            </div>
          )}
          <Select
            label="Regroupement"
            value={regroupement}
            onChange={(e) =>
              aller({ regroupement: e.target.value === 'projet' ? 'projet' : 'ressource' })
            }
            options={[
              { value: 'ressource', label: 'Par ressource' },
              { value: 'projet', label: 'Par projet' },
            ]}
          />
          <MenuColonnesPilotage
            affichage={affichage}
            finances={peutCout}
            choix={choix[regroupement]}
            onChoix={choisir}
            onRetablir={retablir}
          />
          {tout.visible && (
            <Button variante="secondaire" aria-expanded={tout.toutOuvert} onClick={tout.basculer}>
              {tout.toutOuvert ? 'Tout replier' : 'Tout déplier'}
            </Button>
          )}
          <LienTelechargement
            href={adresseExportTableau({
              debut,
              equipe,
              affichage,
              regroupement,
              colonnes: affichees,
              ...(surArretes && courant ? { arrete: courant.id } : {}),
            })}
          >
            Exporter CSV
          </LienTelechargement>
        </div>
      )}
      <Tabs.Content value="charge">
        <TableauPilotage
          debut={debut}
          equipe={equipe}
          affichage={affichage}
          regroupement={regroupement}
          colonnes={affichees}
          equipes={equipes}
          finances={peutCout}
          onTout={setTout}
        />
      </Tabs.Content>
      <Tabs.Content value="arretes">
        {courant && (
          <TableauPilotage
            debut={debut}
            equipe={equipe}
            affichage={affichage}
            regroupement={regroupement}
            colonnes={affichees}
            equipes={equipes}
            finances={peutCout}
            onTout={setTout}
            arrete={courant.id}
          />
        )}
      </Tabs.Content>
      <Tabs.Content value="ecarts">
        <OngletEcarts utilisateurId={utilisateurId} administrateur={administrateur} />
      </Tabs.Content>
    </Tabs.Root>
  );
}
