import {
  ClipboardList,
  FolderKanban,
  KeyRound,
  LogOut,
  Users,
  Home,
  ListTodo,
  ChartNoAxesGantt,
  Settings,
  Info,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { aDroitsDeChef, api } from '../api';
import { useAuth } from '../auth';
import { afficherEn, t, type Langue } from '../langue';
import { Link, sortir, usePath } from '../router';
import { FormulaireMotDePasse } from '../screens/ChangementMotDePasse';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notification } from './Notification';
import { COMMIT, VERSION, useNouvelleVersion } from '../version';
import { useCouleursPerso, useParametres } from '../parametres';
import { CommandeLangue } from './CommandeLangue';
import { CommandeMode } from './CommandeMode';
import { LogoApplication } from './LogoApplication';
import { litProjets, menuControleur } from '../droits';

function NavLink({
  to,
  icone: Icone,
  children,
}: {
  to: string;
  icone: typeof Home;
  children: ReactNode;
}) {
  const chemin = usePath();
  const perso = useCouleursPerso();
  // Le détail d'un calendrier (/calendriers/:id) relève de l'écran Utilisateurs (D-165 (3 bis)).
  const actif =
    to === '/'
      ? chemin === '/'
      : chemin === to ||
        chemin.startsWith(`${to}/`) ||
        (to === '/utilisateurs' && chemin.startsWith('/calendriers/'));
  return (
    <Link
      to={to}
      aria-current={actif ? 'page' : undefined}
      className={`flex h-8 items-center gap-2 rounded-ui px-3 ${
        perso
          ? actif
            ? 'bg-barre-active font-semibold text-texte-barre-active'
            : 'text-texte-barre-laterale hover:bg-barre-active hover:text-texte-barre-active'
          : actif
            ? 'bg-surface-forte font-semibold text-texte'
            : 'text-texte-second hover:bg-surface-entete'
      }`}
    >
      <Icone aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

export function Layout({
  titre,
  menuTitre,
  mention,
  actions,
  children,
}: {
  titre: string;
  /** Titre en menu (fiche d'un projet, D-437) : rendu dans le titre de niveau 1 à la place du texte. */
  menuTitre?: ReactNode;
  /** Mention à côté du titre (ex. « Lecture seule »). */
  mention?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { etat, logout } = useAuth();
  const [erreur, setErreur] = useState(false);
  const [erreurLangue, setErreurLangue] = useState(false);
  const [dialogueMdp, setDialogueMdp] = useState(false);
  const [mdpChange, setMdpChange] = useState(false);
  // Menu « Préférences » (SPEC §8 point 14, D-500) : fermé à chaque chargement.
  const [preferences, setPreferences] = useState(false);
  const idPreferences = useId();
  const Chevron = preferences ? ChevronDown : ChevronRight;
  const user = etat.statut === 'connecte' ? etat.user : null;
  const nouvelleVersion = useNouvelleVersion();
  const bandeau = useParametres().parametres.bandeau;
  // Couleurs choisies (point 6) : classes des zones ; sans choix, classes d'origine (rendu actuel).
  const perso = useCouleursPerso();

  const deconnecter = () => {
    setErreur(false);
    sortir(() => logout().catch(() => setErreur(true)));
  };

  // Langue du compte (SPEC §8 point 12) : enregistrée, puis page rechargée dans cette langue.
  const choisirLangue = (langue: Langue) =>
    sortir(() => {
      setErreurLangue(false);
      return api<void>('/api/auth/langue', { method: 'PATCH', body: { langue } })
        .then(() => afficherEn(langue))
        .catch(() => setErreurLangue(true));
    });

  return (
    <div className="flex h-full">
      <aside
        className={`flex w-56 shrink-0 flex-col border-r border-bordure ${
          perso ? 'bg-barre-laterale text-texte-barre-laterale' : 'bg-surface'
        }`}
      >
        <Link to="/" className="block px-4 py-3 focus-visible:rounded-ui">
          <LogoApplication className="h-10 w-auto max-w-full object-contain object-left" />
        </Link>
        <nav aria-label={t('Navigation principale')} className="flex flex-1 flex-col gap-1 px-2">
          {(user?.est_ressource || (user !== null && !litProjets(user.role))) &&
            !menuControleur(user?.role) && (
              <NavLink to="/mes-taches" icone={ListTodo}>
                {t('Mes tâches')}
              </NavLink>
            )}
          {litProjets(user?.role) && (
            <NavLink to="/" icone={Home}>
              {t('Accueil')}
            </NavLink>
          )}
          {litProjets(user?.role) && !menuControleur(user?.role) && (
            <NavLink to="/projets" icone={FolderKanban}>
              {t('Projets')}
            </NavLink>
          )}
          {(user?.role === 'administrateur' ||
            aDroitsDeChef(user?.role) ||
            menuControleur(user?.role)) && (
            <NavLink to="/pilotage" icone={ChartNoAxesGantt}>
              {t('Pilotage')}
            </NavLink>
          )}
          {(user?.est_ressource || user?.role === 'administrateur' || aDroitsDeChef(user?.role)) &&
            !menuControleur(user?.role) && (
              <NavLink to="/imputations" icone={ClipboardList}>
                {t('Imputations')}
              </NavLink>
            )}
          {user?.role === 'administrateur' && (
            <NavLink to="/utilisateurs" icone={Users}>
              {t('Utilisateurs')}
            </NavLink>
          )}
          {user?.role === 'administrateur' && (
            <NavLink to="/parametres" icone={Settings}>
              {t('Paramètres')}
            </NavLink>
          )}
        </nav>
        <div className="flex flex-col gap-2 border-t border-bordure p-3">
          {user && (
            <p
              className={`truncate text-petit ${perso ? 'text-texte-barre-laterale' : 'text-texte-aide'}`}
              title={user.login}
            >
              {user.nom}
            </p>
          )}
          {erreur && <Notification type="erreur">{t('Déconnexion impossible.')}</Notification>}
          <Button
            variante={perso ? 'barre' : 'discrete'}
            className="justify-start px-2 text-petit font-normal!"
            aria-expanded={preferences}
            aria-controls={preferences ? idPreferences : undefined}
            onClick={() => setPreferences((o) => !o)}
          >
            <SlidersHorizontal aria-hidden className="size-4 shrink-0" />
            {t('Préférences')}
            <Chevron aria-hidden className="ml-auto size-4 shrink-0" />
          </Button>
          {preferences && (
            <div id={idPreferences} className="flex flex-col gap-2">
              <Button
                variante={perso ? 'barre' : 'discrete'}
                className="justify-start px-2 text-petit font-normal! whitespace-nowrap"
                onClick={() => setDialogueMdp(true)}
              >
                <KeyRound aria-hidden className="size-4 shrink-0" />
                {t('Changer mon mot de passe')}
              </Button>
              <CommandeMode />
              {erreurLangue && (
                <Notification type="erreur">{t('Changement de langue impossible.')}</Notification>
              )}
              <CommandeLangue onChoisir={choisirLangue} />
            </div>
          )}
          <Button variante="secondaire" onClick={deconnecter}>
            <LogOut aria-hidden className="size-4" />
            {t('Se déconnecter')}
          </Button>
          <p
            className={`text-petit ${perso ? 'text-texte-barre-laterale' : 'text-texte-aide'}`}
          >{`v${VERSION} · ${COMMIT}`}</p>
        </div>
      </aside>
      <Dialog
        ouvert={dialogueMdp}
        onOuvertChange={setDialogueMdp}
        titre={t('Changer mon mot de passe')}
        description={t('Saisissez votre mot de passe actuel, puis le nouveau.')}
      >
        <FormulaireMotDePasse
          onSucces={() => {
            setDialogueMdp(false);
            setMdpChange(true);
          }}
          onAnnuler={() => setDialogueMdp(false)}
        />
      </Dialog>
      <main className="flex min-w-0 flex-1 flex-col">
        {nouvelleVersion && (
          <div
            role="status"
            className="flex items-center justify-between gap-4 border-b border-warning bg-warning-bg px-6 py-2 text-warning"
          >
            <span>{t('Nouvelle version disponible')}</span>
            <Button variante="secondaire" onClick={() => sortir(() => window.location.reload())}>
              {t('Recharger')}
            </Button>
          </div>
        )}
        <header
          className={`flex items-center justify-between gap-4 border-b border-bordure ${
            perso ? 'bg-bandeau-titre text-texte-bandeau-titre' : 'bg-surface'
          } px-6 py-3`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <h1 className="shrink-0 text-titre font-semibold whitespace-nowrap">
              {menuTitre ?? titre}
            </h1>
            {mention}
            {/* Bandeau d'information (SPEC §8 point 5, D-393) : centré dans l'espace libre (marge de 12 px de chaque côté),
                texte courant, icône Info, une ligne coupée avec ellipse, texte complet en `title`, sans rôle d'annonce ;
                il se réduit avant le titre, sans ajouter de hauteur au bandeau de titre (22 px pour 24 px du titre). */}
            {bandeau && (
              <div className="flex min-w-0 flex-1 justify-center pr-3">
                <p
                  title={bandeau.texte}
                  className="max-w-full min-w-0 truncate rounded-ui border border-info bg-info-bg px-3 py-0.5 text-normal text-info"
                >
                  <Info aria-hidden className="mr-2 inline-block size-4 align-text-bottom" />
                  {bandeau.texte}
                </p>
              </div>
            )}
          </div>
          <div
            className={`flex shrink-0 items-center gap-2${perso ? ' [&_label]:text-texte-bandeau-titre' : ''}`}
          >
            {actions}
          </div>
        </header>
        {user?.role === 'administrateur' && user.mot_de_passe_origine && (
          <div className="px-6 pt-4">
            <Notification type="avertissement">
              {t('Le mot de passe de l’administrateur est celui d’origine : changez-le.')}
            </Notification>
          </div>
        )}
        {mdpChange && (
          <div className="px-6 pt-4">
            <Notification type="succes">{t('Mot de passe changé.')}</Notification>
          </div>
        )}
        <div className="flex-1 overflow-auto p-6">{children}</div>
      </main>
    </div>
  );
}
