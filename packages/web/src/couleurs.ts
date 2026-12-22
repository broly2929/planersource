import { nombreAffiche, t } from './langue';
import {
  estCouleurHexa,
  fondsSelection,
  ROLES_FONDS_CENTRE,
  TAUX_CENTRE,
  texteSur,
  violationsCouleurs,
  TEXTE_BLANC,
  ZONES_COULEUR,
  type Couleurs,
  type EchecContraste,
  type RoleFondCentre,
  type ZoneCouleur,
} from '@planersource/engine';
import type { ChoixMode, ModeResolu } from './mode';

/**
 * Couleurs par zone (SPEC §8 « Paramètres (param, D-374) » points 3 et 6, lot param-2, D-378). Les six zones deviennent
 * des variables CSS sur la racine (`:root`), lues par Tailwind (`@theme`, index.css) : posées une fois au chargement
 * et après un enregistrement, jamais calculées par un composant. Couleurs null (défaut) : aucune variable posée,
 * rendu actuel. Mode clair seulement (D-377 (6) (ix)).
 */

/**
 * Couleurs de l'administrateur à appliquer selon le choix d'affichage (SPEC §8 point 7, D-393) : seulement pour
 * « Couleurs de l'organisation » ; « Clair » (origine) et « Sombre » les ignorent.
 */
export function couleursAppliquees(c: Couleurs | null, choix: ChoixMode): Couleurs | null {
  return choix === 'organisation' ? c : null;
}

/** Variables à poser pour un jeu de couleurs ; objet vide pour null. */
export function variablesCouleurs(c: Couleurs | null): Record<string, string> {
  if (!c) return {};
  // SEC-103, SEC-106 : une zone invalide rend le jeu entier inutilisable (rien posé) ; une teinte invalide est ignorée.
  if (!ZONES_COULEUR.every((z) => estCouleurHexa(c[z]))) return {};
  const texteAccent = texteSur(c.accent);
  // Survol de l'accent : éloigné du texte calculé, pour garder le contraste du texte (blanc : plus foncé).
  const versNoir = texteAccent === TEXTE_BLANC;
  // Teinte du centre (param-4, D-386) : quatre fonds dérivés, même méthode que `accent-bg` ; absente : rien de posé.
  const centre: Record<string, string> = estCouleurHexa(c.teinte_centre)
    ? Object.fromEntries(
        ROLES_FONDS_CENTRE.map((r) => [
          `--color-${r}`,
          `color-mix(in srgb, ${c.teinte_centre} ${TAUX_CENTRE[r] * 100}%, white)`,
        ]),
      )
    : {};
  // Sélection et survol sous une teinte (D-409, BKL-D18) : valeurs `#RRGGBB` du moteur ; sans teinte, rien de plus.
  const sel = fondsSelection(c);
  const selection: Record<string, string> = sel
    ? {
        '--color-accent-bg': sel.selection,
        ...(sel.survol ? { '--color-survol': sel.survol } : {}),
        ...(sel.bordureSelection ? { '--trait-selection': '2px' } : {}),
      }
    : {};
  return {
    ...centre,
    '--color-barre-laterale': c.barre_laterale,
    '--color-texte-barre-laterale': texteSur(c.barre_laterale),
    '--color-barre-active': c.barre_active,
    '--color-texte-barre-active': texteSur(c.barre_active),
    '--color-bandeau-titre': c.bandeau_titre,
    '--color-texte-bandeau-titre': texteSur(c.bandeau_titre),
    '--color-accent': c.accent,
    '--color-texte-accent': texteAccent,
    // Fond de survol des menus, lignes déplacées et cibles de glisser : teinte très claire de d (D-380).
    '--color-accent-bg': `color-mix(in srgb, ${c.accent} 6%, white)`,
    '--color-accent-hover': `color-mix(in srgb, ${c.accent} 85%, ${versNoir ? 'black' : 'white'})`,
    '--color-barre-gantt': c.barres_gantt,
    '--color-barre-gantt-fond': `color-mix(in srgb, ${c.barres_gantt} 20%, white)`,
    '--color-ligne-groupe': c.lignes_groupe,
    ...selection,
  };
}

const NOMS_VARIABLES = [
  ...Object.keys(
    variablesCouleurs({
      ...(Object.fromEntries(ZONES_COULEUR.map((z) => [z, TEXTE_BLANC])) as Couleurs),
      teinte_centre: TEXTE_BLANC,
    }),
  ),
  '--color-survol',
  '--trait-selection',
];

/**
 * Valeurs admises par `setProperty` : `#RRGGBB` ou le `color-mix` calculé sur un `#RRGGBB` (SEC-103) ; épaisseur du
 * liseré de sélection : `2px` seulement (D-409).
 */
const VALEUR_POSABLE =
  /^(#[0-9A-Fa-f]{6}|color-mix\(in srgb, #[0-9A-Fa-f]{6} \d+(\.\d+)?%, (white|black)\))$/;
const valeurPosable = (nom: string, valeur: string): boolean =>
  nom === '--trait-selection' ? valeur === '2px' : VALEUR_POSABLE.test(valeur);

interface Racine {
  style: {
    setProperty(nom: string, valeur: string): void;
    removeProperty(nom: string): unknown;
  };
}

/**
 * Pose les variables sur la racine (retire d'abord toutes celles des zones : null rétablit le défaut). En mode sombre,
 * rien n'est posé : la palette sombre est fixe, les couleurs choisies sont ignorées (D-377 (6) (ix)).
 */
export function poserCouleurs(
  c: Couleurs | null,
  racine: Racine = document.documentElement,
  mode: ModeResolu = 'clair',
): void {
  for (const nom of NOMS_VARIABLES) racine.style.removeProperty(nom);
  if (mode === 'sombre') return;
  for (const [nom, valeur] of Object.entries(variablesCouleurs(c))) {
    if (!valeurPosable(nom, valeur)) continue; // SEC-103 : défense en profondeur
    racine.style.setProperty(nom, valeur);
  }
}

/**
 * Adresse du logo à afficher : en mode sombre, variante sombre ; en mode clair, variante choisie selon le fond de la
 * barre latérale (zone a) : texte calculé blanc → sombre, sinon claire ; sans variante sombre, la claire sert partout
 * (SPEC §8 points 3 et 7).
 */
export function choisirLogo(
  p: { logo: { clair: string | null; sombre: string | null }; couleurs: Couleurs | null },
  defauts: { clair: string; sombre: string },
  mode: ModeResolu = 'clair',
): string {
  const sombre =
    mode === 'sombre' ||
    (p.couleurs !== null && texteSur(p.couleurs.barre_laterale) === TEXTE_BLANC);
  if (p.logo.clair) return sombre ? (p.logo.sombre ?? p.logo.clair) : p.logo.clair;
  return sombre ? defauts.sombre : defauts.clair;
}

const nombre = (n: number): string => nombreAffiche(n);
/** Rapport tronqué à une décimale : un rapport en dessous du seuil ne s'affiche jamais égal à lui. */
const rapportAffiche = (r: number): string => nombre(Math.floor(r * 10) / 10);

const TEXTE_ZONE: Partial<Record<ZoneCouleur, string>> = {
  barre_laterale: t('Le texte de la barre latérale'),
  barre_active: t('Le texte de l’élément actif de la barre latérale'),
  bandeau_titre: t('Le texte du bandeau de titre'),
  accent: t('Le texte des boutons principaux'),
};

const ROLE_CENTRE: Record<string, string> = {
  texte: t('le texte'),
  'texte-fort': t('le texte fort'),
  'texte-second': t('le texte secondaire'),
  'texte-aide': t('le texte d’aide'),
  'texte-discret': t('le texte discret'),
  accent: t('l’accent'),
  danger: t('les erreurs'),
  flag: t('les alertes'),
  warning: t('les avertissements'),
  barres_gantt: t('les barres du Gantt'),
  'trait-accent': t('les traits d’accent'),
  'trait-warning': t('la ligne du jour'),
  'gantt-sous-projet': t('les traits de sous-projet'),
  'gantt-jalon': t('les jalons'),
  'gantt-lien': t('les liens du Gantt'),
  'gantt-close-trait': t('les traits des lignes closes'),
};
const FOND_CENTRE: Record<RoleFondCentre, string> = {
  fond: t('le fond de page'),
  surface: t('les cadres'),
  'surface-alt': t('les lignes alternées'),
  'surface-entete': t('les en-têtes de tableaux'),
};

function messageDe(e: EchecContraste): string {
  const chiffres = t('({0}:1, {1}:1 requis)', rapportAffiche(e.rapport), nombre(e.seuil));
  const sur =
    e.sur === 'lignes_groupe'
      ? t('les lignes de groupe')
      : e.sur === 'fond_accent'
        ? t('les fonds de survol')
        : t('le blanc');
  if (e.code === 'contraste_centre') {
    const role = ROLE_CENTRE[e.role ?? ''] ?? t('le texte');
    const fond = FOND_CENTRE[(e.sur as RoleFondCentre) ?? 'fond'];
    return t('La teinte du centre rend {0} peu lisible sur {1} {2}.', role, fond, chiffres);
  }
  if (e.code === 'contraste_texte') {
    return t(
      '{0} manque de contraste {1}.',
      TEXTE_ZONE[e.zone as ZoneCouleur] ?? t('Le texte'),
      chiffres,
    );
  }
  if (e.code === 'contraste_accent')
    return t('L’accent manque de contraste sur {0} {1}.', sur, chiffres);
  return t('Les barres du Gantt manquent de contraste sur {0} {1}.', sur, chiffres);
}

/** Refus 422 de contraste du serveur : message nommant la zone fautive (`code` et `zone` de la réponse). */
export function messageRefusContraste(code: string, zone: string | undefined): string {
  if (code === 'contraste_centre') return t('Contraste insuffisant : la teinte du centre.');
  const texte = zone ? TEXTE_ZONE[zone as ZoneCouleur] : undefined;
  const sujet =
    code === 'contraste_texte' && texte
      ? texte
      : code === 'contraste_accent'
        ? t('L’accent')
        : code === 'contraste_barres'
          ? t('Les barres du Gantt')
          : null;
  if (!sujet) return t('Contraste insuffisant.');
  return t('Contraste insuffisant : {0}{1}.', sujet.charAt(0).toLowerCase(), sujet.slice(1));
}

/** Messages en clair, un par règle violée, dans l'ordre de la SPEC. */
export function messagesContraste(c: Couleurs): string[] {
  return violationsCouleurs(c).map(messageDe);
}
