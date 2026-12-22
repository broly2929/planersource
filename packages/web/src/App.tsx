import { t } from './langue';
import { AuthProvider, useAuth } from './auth';
import { ChangementMotDePasse } from './screens/ChangementMotDePasse';
import { Chargement, Vide } from './components/Etat';
import { useSynchroLangue } from './langue/synchro';
import { Layout } from './components/Layout';
import { Redirect, usePath, useSearch } from './router';
import { Accueil } from './screens/Accueil';
import { CalendrierDetail } from './screens/Calendriers';
import { Connexion } from './screens/Connexion';
import { Imputations } from './screens/Imputations';
import { MesTaches } from './screens/MesTaches';
import { Pilotage, RedirectionPlanDeCharge } from './screens/Pilotage';
import { PlanningManuel } from './screens/PlanningManuel';
import { Projets } from './screens/EcranProjets';
import { ProjetDetail } from './screens/Projets';
import { ModeProvider } from './modeContexte';
import { ParametresProvider } from './parametres';
import { Parametres } from './screens/Parametres';
import { Utilisateurs } from './screens/Utilisateurs';
import { litProjets, menuControleur } from './droits';

/** Ancienne adresse /validation[?semaine=…] (D-247) : onglet Validation de l'écran Imputations. */
function AncienneValidation() {
  const semaine = useSearch().get('semaine');
  return (
    <Redirect
      to={`/imputations?onglet=validation${semaine === null ? '' : `&semaine=${semaine}`}`}
    />
  );
}

function Routes() {
  const path = usePath();
  const { etat } = useAuth();
  useSynchroLangue();

  if (etat.statut === 'chargement') {
    return (
      <div className="p-6">
        <Chargement />
      </div>
    );
  }
  if (path === '/connexion') {
    return (
      <>
        <Redirect to="/" when={etat.statut === 'connecte'} />
        {etat.statut === 'anonyme' && <Connexion />}
      </>
    );
  }
  if (etat.statut === 'anonyme') return <Redirect to="/connexion" />;
  if (etat.user.doit_changer_mot_de_passe) return <ChangementMotDePasse />;
  // Rôle ressource (D-148 (5)) : aucun accès aux projets, redirection vers « Mes tâches ».
  const restreint = !litProjets(etat.user.role);
  // Contrôleur de gestion (D-434 point 2) : Accueil, Pilotage et fiche d'un projet seulement ; le reste ramène à « / ».
  if (
    menuControleur(etat.user.role) &&
    (/^\/(projets|modeles|validation|imputations|mes-taches|utilisateurs|parametres|equipes|calendriers)\/?$/.test(
      path,
    ) ||
      /^\/calendriers\/\d+$/.test(path) ||
      /^\/projets\/\d+\/planning-manuel\//.test(path))
  ) {
    return <Redirect to="/" />;
  }
  if (path === '/mes-taches') return <MesTaches />;
  if (
    restreint &&
    (path === '/' || /^\/(projets|modeles|validation|plan-de-charge|pilotage)(\/|$)/.test(path))
  ) {
    return <Redirect to="/mes-taches" />;
  }
  if (path === '/') return <Accueil />;
  if (path === '/utilisateurs') return <Utilisateurs />;
  // Paramètres (SPEC §8 point 1) : administrateur seul ; autre rôle : « / » sans entrée d'historique (règle de
  // /calendriers/:id ; le rôle ressource arrive sur /mes-taches par la redirection existante).
  if (path === '/parametres') {
    return etat.user.role === 'administrateur' ? <Parametres /> : <Redirect to="/" />;
  }
  // REX-5 (D-165 (3), (3 bis)) : anciens écrans Équipes et Calendriers, remplacés par des onglets.
  const admin = etat.user.role === 'administrateur';
  const ancien = /^\/(equipes|calendriers)$/.exec(path);
  if (ancien) {
    return <Redirect to={admin ? `/utilisateurs?onglet=${ancien[1]}` : '/'} />;
  }
  if (/^\/calendriers\/\d+$/.test(path) && !admin) return <Redirect to="/" />;
  const detail = /^\/calendriers\/(\d+)$/.exec(path);
  if (detail) return <CalendrierDetail id={detail[1]!} />;
  if (path === '/projets') return <Projets />;
  // D-247 : anciens écrans Modèles et Validation, devenus des onglets (redirections sans entrée d'historique).
  if (path === '/modeles') return <Redirect to="/projets?onglet=modeles" />;
  if (path === '/plan-de-charge') return <RedirectionPlanDeCharge />;
  if (path === '/pilotage') return <Pilotage />;
  if (path === '/imputations') return <Imputations />;
  if (path === '/validation') return <AncienneValidation />;
  const projet = /^\/projets\/(\d+)$/.exec(path);
  if (projet) return <ProjetDetail id={projet[1]!} />;
  const manuel = /^\/projets\/(\d+)\/planning-manuel\/(\d+)$/.exec(path);
  if (manuel) return <PlanningManuel projetId={manuel[1]!} activiteId={manuel[2]!} />;
  return (
    <Layout titre={t('Page introuvable')}>
      <Vide>{t('Cette page n’existe pas.')}</Vide>
    </Layout>
  );
}

export function App() {
  return (
    <ModeProvider>
      <ParametresProvider>
        <AuthProvider>
          <Routes />
        </AuthProvider>
      </ParametresProvider>
    </ModeProvider>
  );
}
