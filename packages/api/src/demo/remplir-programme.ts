import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { jourPlus, motDePasseDemo, Session } from './remplir.js';

/**
 * Jeu de démonstration « grand projet » (D-427, options ratifiées par le porteur le 2026-12-15).
 *
 * Programme « Horizon » : projet racine `HORIZON`, sous-projets `PILOTAGE` (core team) et `BL1` à `BL5` (une
 * baseline par sous-projet, un an chacune). Trois groupes tournants de personnes (A : BL1 puis BL4 ; B : BL2 puis
 * BL5 ; C : BL3), plus une core team de 10. Toutes les dates sont relatives au jour J (paramètre, jamais lu de
 * l'horloge).
 *
 * Méthode hybride : la structure, les absences, les taux, les références, les clôtures, les bilans et les calculs
 * passent par l'API (`app.inject`) ; les imputations des groupes et les feuilles de temps de deux ans sont écrites
 * en SQL ensembliste depuis le travail planifié antérieur à J (une tâche par personne et par jour), puis relues
 * par le dernier calcul. La core team est imputée par le serveur lui-même (imputation automatique au temps
 * restant, D-423).
 */
export type TailleProgramme = 'complete' | 'reduite';

export interface OptionsDemoProgramme {
  /** Jour J du lancement (AAAA-MM-JJ). */
  jour: string;
  taille?: TailleProgramme;
  /** Suivi de l'avancement (CLI) ; rien par défaut. */
  journal?: (message: string) => void;
}

export interface ResumeDemoProgramme {
  jour: string;
  projets: Record<string, number>;
  arretes: string[];
  /** Avertissements du dernier calcul (`reste_non_pose`) : vide dans un jeu nominal. */
  avertissements: unknown[];
  comptes: { chefProgramme: string; costManager: string; chefsBl: string[] };
  personnes: number;
}

interface CompositionGroupe {
  systeme: number;
  logiciel: number[];
  validation: number[];
}

export interface DimensionsProgramme {
  groupe: CompositionGroupe;
  parGroupe: number;
  groupes: number;
  coreTeam: number;
  personnes: number;
  equipes: number;
}

const COMPOSITIONS: Record<TailleProgramme, CompositionGroupe> = {
  complete: { systeme: 10, logiciel: [20, 20, 20], validation: [13, 13, 14] },
  reduite: { systeme: 2, logiciel: [2, 2, 2], validation: [2, 2, 2] },
};
const GROUPES = ['A', 'B', 'C'] as const;
type Groupe = (typeof GROUPES)[number];

export function dimensionsProgramme(taille: TailleProgramme): DimensionsProgramme {
  const groupe = COMPOSITIONS[taille];
  const somme = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const parGroupe = groupe.systeme + somme(groupe.logiciel) + somme(groupe.validation);
  const equipesParGroupe = 1 + groupe.logiciel.length + groupe.validation.length;
  return {
    groupe,
    parGroupe,
    groupes: GROUPES.length,
    coreTeam: CORE_TEAM.length,
    personnes: parGroupe * GROUPES.length + CORE_TEAM.length,
    equipes: equipesParGroupe * GROUPES.length + 1,
  };
}

type Role = 'administrateur' | 'chef_de_projet' | 'leader_metier' | 'ressource';

/** Core team : fonction (nom de son activité de pilotage), rôle applicatif, taux de base. */
const CORE_TEAM: { activite: string; role: Role; taux: number }[] = [
  { activite: 'Management de projet', role: 'chef_de_projet', taux: 950 },
  { activite: 'Contrôle des coûts', role: 'administrateur', taux: 900 },
  { activite: 'Cybersécurité', role: 'ressource', taux: 920 },
  { activite: 'Planification et reporting', role: 'leader_metier', taux: 850 },
  { activite: 'Intégration et validation programme', role: 'leader_metier', taux: 880 },
  { activite: 'Assurance qualité', role: 'ressource', taux: 820 },
  { activite: 'Gestion de configuration', role: 'ressource', taux: 800 },
  { activite: 'Sûreté de fonctionnement', role: 'ressource', taux: 860 },
  { activite: 'Architecture programme', role: 'ressource', taux: 940 },
  { activite: 'Achats et sous-traitance', role: 'ressource', taux: 780 },
];

/** Prénoms et noms courants, combinés de façon déterministe : personnes fictives. */
const PRENOMS = [
  'Camille',
  'Julien',
  'Sophie',
  'Nicolas',
  'Claire',
  'Thomas',
  'Émilie',
  'Antoine',
  'Laura',
  'Mathieu',
  'Sarah',
  'Pierre',
  'Julie',
  'Alexandre',
  'Marine',
  'Romain',
  'Pauline',
  'Hugo',
  'Céline',
  'Maxime',
  'Manon',
  'Guillaume',
  'Chloé',
  'Florian',
  'Léa',
  'Vincent',
  'Inès',
  'Sébastien',
  'Lucie',
  'Benoît',
  'Anaïs',
  'Damien',
  'Élodie',
  'Quentin',
  'Margaux',
  'Olivier',
  'Aurélie',
  'Kevin',
  'Justine',
  'Yann',
];
const NOMS = [
  'Martin',
  'Bernard',
  'Dubois',
  'Thomas',
  'Robert',
  'Richard',
  'Petit',
  'Durand',
  'Leroy',
  'Moreau',
  'Simon',
  'Laurent',
  'Lefebvre',
  'Michel',
  'Garcia',
  'David',
  'Bertrand',
  'Roux',
  'Vincent',
  'Fournier',
  'Morel',
  'Girard',
  'André',
  'Lefèvre',
  'Mercier',
  'Dupont',
  'Lambert',
  'Bonnet',
  'François',
  'Martinez',
  'Legrand',
  'Garnier',
  'Faure',
  'Rousseau',
  'Blanc',
  'Guerin',
  'Muller',
  'Henry',
  'Roussel',
  'Nicolas',
  'Perrin',
  'Morin',
  'Mathieu',
  'Clément',
  'Gauthier',
  'Dumont',
  'Lopez',
  'Fontaine',
  'Chevalier',
  'Robin',
  'Masson',
  'Sanchez',
  'Gerard',
  'Nguyen',
  'Boyer',
  'Denis',
  'Lemaire',
  'Duval',
  'Joly',
  'Gautier',
];

/** Personne n° k (0 à 339) : couple (prénom, nom) unique tant que k < 40 × 60. */
function personne(k: number): { nom: string; login: string; initiales: string } {
  const prenom = PRENOMS[k % PRENOMS.length]!;
  const nom = NOMS[(Math.floor(k / PRENOMS.length) * 7 + (k % PRENOMS.length)) % NOMS.length]!;
  const ascii = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return {
    nom: `${prenom} ${nom}`,
    login: `${ascii(prenom)}.${ascii(nom)}`,
    initiales: `${prenom[0]}${nom[0]}`.toUpperCase(),
  };
}

const TACHES_SYSTEME = [
  'Analyse des besoins',
  'Spécification système',
  'Architecture système',
  'Modélisation',
  'Revue de conception',
  'Support au développement',
  'Support à la validation',
  'Bilan de la baseline',
];
const TACHES_LOGICIEL = [
  'Conception logicielle',
  'Développement lot 1',
  'Développement lot 2',
  'Développement lot 3',
  'Développement lot 4',
  'Intégration logicielle',
  'Durcissement',
  'Correction des anomalies',
];
const TACHES_VALIDATION = [
  'Plan de validation',
  'Préparation des essais',
  'Essais unitaires',
  "Essais d'intégration",
  'Essais système',
  'Recette',
];

/** Baselines : décalage du début en mois depuis J, groupe, « Replan M6 » si le 6e mois est passé à J. */
const BASELINES: { code: string; debutMois: number; groupe: Groupe }[] = [
  { code: 'BL1', debutMois: -24, groupe: 'A' },
  { code: 'BL2', debutMois: -18, groupe: 'B' },
  { code: 'BL3', debutMois: -10, groupe: 'C' },
  { code: 'BL4', debutMois: -6, groupe: 'A' },
  { code: 'BL5', debutMois: -2, groupe: 'B' },
];
/** Allongement du replan (jours calendaires) des dernières tâches Logiciel et Validation et des derniers jalons. */
const ALLONGEMENT_REPLAN = 14;

/** Ajoute n mois à un jour AAAA-MM-JJ, en gardant le jour du mois (ramené au dernier jour si besoin). */
export function moisPlus(jour: string, n: number): string {
  const [a, m, j] = jour.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + n;
  const an = Math.floor(total / 12);
  const mois = total % 12;
  const dernier = new Date(Date.UTC(an, mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(an, mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}
const jourSemaine = (jour: string): number => new Date(`${jour}T00:00:00Z`).getUTCDay();
const ouvreApres = (jour: string): string => {
  const w = jourSemaine(jour);
  return w === 6 ? jourPlus(jour, 2) : w === 0 ? jourPlus(jour, 1) : jour;
};
const ouvreAvant = (jour: string): string => {
  const w = jourSemaine(jour);
  return w === 6 ? jourPlus(jour, -1) : w === 0 ? jourPlus(jour, -2) : jour;
};
const lundiDe = (jour: string): string => jourPlus(jour, -((jourSemaine(jour) + 6) % 7));
const ecartJours = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const joursOuvres = (debut: string, fin: string): number => {
  let n = 0;
  for (let d = debut; d <= fin; d = jourPlus(d, 1)) if (jourSemaine(d) % 6 !== 0) n += 1;
  return n;
};
const finDuMois = (jour: string): string => {
  const [a, m] = jour.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};

/** Dimanche de Pâques (calcul grégorien). */
function paques(an: number): string {
  const a = an % 19;
  const b = Math.floor(an / 100);
  const c = an % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

/** Jours fériés nationaux d'une année. */
function feries(an: number): { jour: string; libelle: string }[] {
  const p = paques(an);
  return [
    { jour: `${an}-01-01`, libelle: "Jour de l'an" },
    { jour: jourPlus(p, 1), libelle: 'Lundi de Pâques' },
    { jour: `${an}-05-01`, libelle: 'Fête du travail' },
    { jour: `${an}-05-08`, libelle: 'Victoire 1945' },
    { jour: jourPlus(p, 39), libelle: 'Ascension' },
    { jour: jourPlus(p, 50), libelle: 'Lundi de Pentecôte' },
    { jour: `${an}-07-14`, libelle: 'Fête nationale' },
    { jour: `${an}-08-15`, libelle: 'Assomption' },
    { jour: `${an}-11-01`, libelle: 'Toussaint' },
    { jour: `${an}-11-11`, libelle: 'Armistice' },
    { jour: `${an}-12-25`, libelle: 'Noël' },
  ]
    .filter((f, i, tous) => tous.findIndex((x) => x.jour === f.jour) === i)
    .sort((x, y) => (x.jour < y.jour ? -1 : 1));
}

/** Lundi de la semaine ISO n d'une année. */
function lundiSemaineIso(an: number, n: number): string {
  const quatreJanvier = `${an}-01-04`;
  return jourPlus(lundiDe(quatreJanvier), (n - 1) * 7);
}

/**
 * Congés d'une personne pour une année : 5 semaines (lundi au vendredi), 25 jours ouvrés. Printemps : semaine ISO
 * 16 à 18 ; été : 3 semaines à partir de la semaine 28 à 32 ; fin d'année : semaine du lundi entre le 12 et le
 * 18 décembre, ou la précédente une personne sur deux. Le choix dépend du rang de la personne (déterministe).
 */
function conges(an: number, k: number): { debut: string; fin: string }[] {
  const printemps = lundiSemaineIso(an, 16 + (k % 3));
  const ete = lundiSemaineIso(an, 28 + (k % 5));
  // fin d'année en deux vagues (personnes paires et impaires) : jamais tout le programme absent la même semaine
  const noel = jourPlus(lundiDe(`${an}-12-18`), k % 2 === 0 ? 0 : -7);
  return [
    { debut: printemps, fin: jourPlus(printemps, 4) },
    { debut: ete, fin: jourPlus(ete, 18) },
    { debut: noel, fin: jourPlus(noel, 4) },
  ];
}

/** Découpe [debut, fin] en n fenêtres contiguës de longueurs voisines. */
function fenetres(debut: string, fin: string, n: number): { debut: string; fin: string }[] {
  const total = ecartJours(debut, fin) + 1;
  return Array.from({ length: n }, (_, i) => ({
    debut: jourPlus(debut, Math.floor((i * total) / n)),
    fin: jourPlus(debut, Math.floor(((i + 1) * total) / n) - 1),
  }));
}

interface Membre {
  id: number;
  login: string;
}
interface Equipe {
  nom: string;
  membres: Membre[];
}
interface GroupeCree {
  systeme: Equipe;
  logiciel: Equipe[];
  validation: Equipe[];
  chef: Membre;
}
interface Feuille {
  id: number;
  equipe: Equipe;
}

export async function remplirDemoProgramme(
  app: FastifyInstance,
  pool: pg.Pool,
  { jour, taille = 'complete', journal = () => undefined }: OptionsDemoProgramme,
): Promise<ResumeDemoProgramme> {
  const dims = dimensionsProgramme(taille);
  const admin = await Session.ouvrir(app, 'admin');
  const debutProgramme = ouvreApres(moisPlus(jour, -24));
  const finProgramme = moisPlus(jour, 12);

  // Calendrier par défaut : jours fériés de toute la période, jusqu’à la fin du programme + 2 ans (horizon du calcul
  // non couvert depuis D-440 : D0 + 10 ans ; sans effet, le jeu finit dans l’année).
  const { rows: cal } = await pool.query<{ id: number }>(
    'SELECT id FROM calendrier WHERE est_defaut',
  );
  const calendrier = cal[0]!.id;
  for (
    let an = Number(debutProgramme.slice(0, 4));
    an <= Number(finProgramme.slice(0, 4)) + 2;
    an++
  ) {
    for (const f of feries(an)) await admin.creer(`/api/calendriers/${calendrier}/feries`, f);
  }
  journal('Calendrier : jours fériés posés');

  // Personnes, équipes, taux (revalorisés chaque année : J−24, J−12, J).
  let rang = 0;
  const debutsTaux = [moisPlus(jour, -24), moisPlus(jour, -12), jour];
  const creerPersonne = async (equipeId: number, role: Role, base: number): Promise<Membre> => {
    const k = rang;
    rang += 1;
    const p = personne(k);
    const u = await admin.creer('/api/utilisateurs', {
      login: p.login,
      nom: p.nom,
      initiales: p.initiales,
      mot_de_passe: motDePasseDemo(p.login),
      role,
      est_ressource: true,
      equipe_id: equipeId,
    });
    for (const [i, debut] of debutsTaux.entries()) {
      const suivant = debutsTaux[i + 1];
      await admin.creer(`/api/utilisateurs/${u.id}/taux`, {
        debut,
        fin: suivant ? jourPlus(suivant, -1) : null,
        montant: Math.round(base * 1.03 ** i),
      });
    }
    for (
      let an = Number(debutProgramme.slice(0, 4));
      an <= Number(finProgramme.slice(0, 4));
      an++
    ) {
      for (const c of conges(an, k)) {
        if (c.debut < debutProgramme || c.fin > finProgramme) continue;
        await admin.creer('/api/absences', {
          ressource_id: u.id,
          debut: c.debut,
          fin: c.fin,
          portion: 'journee',
          motif: 'conge',
        });
      }
    }
    return { id: u.id as number, login: p.login };
  };

  const equipeCore = await admin.creer('/api/equipes', { nom: 'Core team' });
  const core: Membre[] = [];
  for (const c of CORE_TEAM)
    core.push(await creerPersonne(equipeCore.id as number, c.role, c.taux));
  const chefProgramme = core[0]!;
  const costManager = core[1]!;

  const groupes = new Map<Groupe, GroupeCree>();
  for (const g of GROUPES) {
    const equipe = async (nom: string, n: number, base: number, chef = false): Promise<Equipe> => {
      const e = await admin.creer('/api/equipes', { nom: `${nom} · Groupe ${g}` });
      const membres: Membre[] = [];
      for (let i = 0; i < n; i++) {
        const role: Role = chef && i === 0 ? 'chef_de_projet' : 'ressource';
        membres.push(await creerPersonne(e.id as number, role, base + 10 * (i % 6)));
      }
      return { nom, membres };
    };
    const systeme = await equipe('Système', dims.groupe.systeme, 750, true);
    const logiciel: Equipe[] = [];
    for (const [i, n] of dims.groupe.logiciel.entries()) {
      logiciel.push(await equipe(`Logiciel ${i + 1}`, n, 600));
    }
    const validation: Equipe[] = [];
    for (const [i, n] of dims.groupe.validation.entries()) {
      validation.push(await equipe(`Validation ${i + 1}`, n, 580));
    }
    groupes.set(g, { systeme, logiciel, validation, chef: systeme.membres[0]! });
    journal(`Groupe ${g} : ${dims.parGroupe} personnes`);
  }

  // Projets.
  const projets: Record<string, number> = {};
  const racine = await admin.creer('/api/projets', {
    code: 'HORIZON',
    nom: 'Programme Horizon',
    date_debut: debutProgramme,
    chef_id: chefProgramme.id,
    otp: 'OTP-HORIZON',
  });
  projets.HORIZON = racine.id as number;
  const pilotage = await admin.creer('/api/projets', {
    code: 'PILOTAGE',
    nom: 'Pilotage programme',
    date_debut: debutProgramme,
    parent_id: racine.id,
    chef_id: chefProgramme.id,
    otp: 'OTP-HZ-PIL',
  });
  projets.PILOTAGE = pilotage.id as number;
  for (const m of core) {
    await admin.creer(`/api/projets/${pilotage.id}/affectations`, { ressource_id: m.id });
  }
  const finPilotage = ouvreAvant(finProgramme);
  for (const [i, c] of CORE_TEAM.entries()) {
    const a = await admin.creer(`/api/projets/${pilotage.id}/activites`, {
      nom: c.activite,
      mode: 'REGUL',
      debut_valide: debutProgramme,
      fin_valide: finPilotage,
    });
    // Temps restant (D-423) : le serveur impute lui-même chaque jour, de J−24 à J.
    await admin.creer(`/api/activites/${a.id}/assignations`, {
      ressource_id: core[i]!.id,
      taux: 100,
      charge_assignee: 0,
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
  }
  journal('Pilotage programme : core team imputée au temps restant');

  interface Baseline {
    code: string;
    id: number;
    debut: string;
    fin: string;
    groupe: GroupeCree;
    feuilles: Feuille[];
    parents: number[];
    /** Tâches et jalons allongés par le replan. */
    replan: { activites: { id: number; fin: string }[]; jalons: { id: number; date: string }[] };
  }
  const baselines: Baseline[] = [];
  for (const spec of BASELINES) {
    const groupe = groupes.get(spec.groupe)!;
    const debut = ouvreApres(moisPlus(jour, spec.debutMois));
    const fin = ouvreAvant(jourPlus(moisPlus(debut, 12), -1));
    const p = await admin.creer('/api/projets', {
      code: spec.code,
      nom: `Baseline ${spec.code.slice(2)}`,
      date_debut: debut,
      parent_id: racine.id,
      chef_id: groupe.chef.id,
      otp: `OTP-HZ-${spec.code}`,
    });
    const id = p.id as number;
    projets[spec.code] = id;
    const equipes = [groupe.systeme, ...groupe.logiciel, ...groupe.validation];
    for (const e of equipes) {
      for (const m of e.membres) {
        await admin.creer(`/api/projets/${id}/affectations`, { ressource_id: m.id });
      }
    }
    const b: Baseline = {
      code: spec.code,
      id,
      debut,
      fin,
      groupe,
      feuilles: [],
      parents: [],
      replan: { activites: [], jalons: [] },
    };
    const jalon = (nom: string, date: string) =>
      admin.creer(`/api/projets/${id}/jalons`, { nom, type: 'fixe', date_validee: date });
    await jalon('Lancement', debut);
    const parent = async (nom: string, parentId: number | null = null) => {
      const a = await admin.creer(`/api/projets/${id}/activites`, {
        nom,
        parent_id: parentId,
      });
      b.parents.push(a.id as number);
      return a.id as number;
    };
    const chaine = async (parentId: number, equipe: Equipe, taches: string[]) => {
      const ids: number[] = [];
      for (const [i, w] of fenetres(debut, fin, taches.length).entries()) {
        const vendu = Math.round(equipe.membres.length * joursOuvres(w.debut, w.fin) * 0.9);
        const a = await admin.creer(`/api/projets/${id}/activites`, {
          nom: taches[i]!,
          parent_id: parentId,
          mode: 'REGUL',
          debut_valide: w.debut,
          fin_valide: w.fin,
          charge_vendue: vendu,
        });
        for (const m of equipe.membres) {
          await admin.creer(`/api/activites/${a.id}/assignations`, {
            ressource_id: m.id,
            taux: 100,
            charge_assignee: 0,
            charge_depuis_taux: true,
          });
        }
        b.feuilles.push({ id: a.id as number, equipe });
        ids.push(a.id as number);
        if (i === taches.length - 1) {
          b.replan.activites.push({ id: a.id as number, fin: jourPlus(w.fin, ALLONGEMENT_REPLAN) });
        }
      }
      for (let i = 0; i + 1 < ids.length; i++) {
        await admin.creer(`/api/projets/${id}/dependances`, {
          predecesseur_id: ids[i],
          successeur_id: ids[i + 1],
          type: 'FD',
          delai: 0,
        });
      }
      return ids;
    };
    const sys = await chaine(await parent('Système'), groupe.systeme, TACHES_SYSTEME);
    const pereLogiciel = await parent('Logiciel');
    const logs: number[][] = [];
    for (const e of groupe.logiciel) {
      logs.push(await chaine(await parent(e.nom, pereLogiciel), e, TACHES_LOGICIEL));
    }
    const pereValidation = await parent('Validation');
    const vals: number[][] = [];
    for (const e of groupe.validation) {
      vals.push(await chaine(await parent(e.nom, pereValidation), e, TACHES_VALIDATION));
    }
    // Liens entre équipes, cohérents avec les fenêtres (prédécesseur fini avant le successeur).
    const lien = (p: number, s: number) =>
      admin.creer(`/api/projets/${id}/dependances`, {
        predecesseur_id: p,
        successeur_id: s,
        type: 'FD',
        delai: 0,
      });
    for (const [k, log] of logs.entries()) {
      await lien(sys[4]!, log[5]!); // Revue de conception → Intégration logicielle
      const val = vals[k % vals.length]!;
      await lien(log[3]!, val[3]!); // Développement lot 3 → Essais d'intégration
    }
    for (const val of vals) await lien(sys[1]!, val[2]!); // Spécification système → Essais unitaires
    const jalonsFin: [string, string][] = [
      ['Revue de conception', ouvreApres(moisPlus(debut, 3))],
      ['Gel du code', ouvreApres(moisPlus(debut, 9))],
      ['Livraison', ouvreApres(moisPlus(debut, 10))],
      ['Recette', ouvreApres(moisPlus(debut, 11))],
      ['Clôture', fin],
    ];
    for (const [nom, date] of jalonsFin) {
      const j = await jalon(nom, date);
      if (nom === 'Livraison' || nom === 'Recette' || nom === 'Clôture') {
        b.replan.jalons.push({
          id: j.id as number,
          date: ouvreApres(jourPlus(date, ALLONGEMENT_REPLAN)),
        });
      }
    }
    baselines.push(b);
    journal(`${spec.code} : ${b.feuilles.length} tâches`);
  }

  const calcul = async (d0: string) =>
    (await admin.envoyer('POST', '/api/calcul', { d0 }, 200)) as unknown as {
      avertissements: unknown[];
    };
  await calcul(debutProgramme);
  for (const b of baselines) {
    await admin.creer(`/api/projets/${b.id}/references`, { nom: 'Initiale' });
  }
  journal('Calcul initial et références « Initiale »');

  // Replan M6 des baselines dont le sixième mois est passé à J : dernières tâches et jalons allongés.
  const replanifiees = baselines.filter((b) => moisPlus(b.debut, 6) < jour);
  for (const b of replanifiees) {
    for (const a of b.replan.activites) {
      await admin.envoyer(
        'PATCH',
        `/api/activites/${a.id}`,
        { fin_valide: ouvreAvant(a.fin) },
        200,
      );
    }
    for (const j of b.replan.jalons) {
      await admin.envoyer('PATCH', `/api/jalons/${j.id}`, { date_validee: j.date }, 200);
    }
  }
  await calcul(debutProgramme);
  for (const b of replanifiees) {
    await admin.creer(`/api/projets/${b.id}/references`, { nom: 'Replan M6' });
  }
  journal('Replan M6 et références');

  // Deux ans d'imputations (SQL ensembliste) : le travail planifié antérieur à J des groupes, puis les feuilles.
  const lundiJ = lundiDe(jour);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO imputation (assignation_id, jour, charge)
       SELECT t.assignation_id, t.jour, sum(t.charge)
         FROM travail_planifie t JOIN assignation s ON s.id = t.assignation_id
        WHERE t.jour < $1::date AND NOT s.imputation_auto
        GROUP BY t.assignation_id, t.jour
       HAVING sum(t.charge) > 0`,
      [jour],
    );
    await client.query(
      `WITH reel AS (SELECT assignation_id, sum(charge) AS r FROM imputation GROUP BY 1)
       UPDATE assignation s
          SET charge_reelle = reel.r,
              reste_a_faire = GREATEST(0, s.charge_assignee - reel.r),
              charge_assignee = reel.r + GREATEST(0, s.charge_assignee - reel.r)
         FROM reel WHERE reel.assignation_id = s.id AND NOT s.imputation_auto`,
    );
    await client.query(
      `INSERT INTO feuille_temps (ressource_id, lundi, statut)
       SELECT DISTINCT s.ressource_id, date_trunc('week', i.jour)::date,
              CASE WHEN date_trunc('week', i.jour)::date < $1::date THEN 'validee' ELSE 'brouillon' END
         FROM imputation i JOIN assignation s ON s.id = i.assignation_id
       ON CONFLICT (ressource_id, lundi) DO NOTHING`,
      [lundiJ],
    );
    // Validateur : le chef du projet ; pour sa propre feuille, le chef du programme ; pour celle du chef du
    // programme, le cost manager (administrateur).
    await client.query(
      `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
       SELECT DISTINCT f.id, s.projet_id,
              CASE WHEN p.chef_id <> f.ressource_id THEN p.chef_id
                   WHEN $1::int <> f.ressource_id THEN $1::int ELSE $2::int END,
              f.lundi + 7
         FROM feuille_temps f
         JOIN assignation s ON s.ressource_id = f.ressource_id
         JOIN imputation i ON i.assignation_id = s.id AND i.jour BETWEEN f.lundi AND f.lundi + 6
         JOIN projet p ON p.id = s.projet_id
        WHERE f.statut = 'validee' AND i.charge > 0`,
      [chefProgramme.id, costManager.id],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  journal('Imputations et feuilles de deux ans');

  // BL1 et BL2 terminées : activités closes (feuilles, puis parents du plus profond au plus haut), projets clos.
  for (const b of baselines.filter((x) => x.fin < jour && moisPlus(x.debut, 12) < jour)) {
    for (const f of b.feuilles) {
      await admin.envoyer('PATCH', `/api/activites/${f.id}`, { close: true }, 200);
    }
    for (const p of [...b.parents].reverse()) {
      await admin.envoyer('PATCH', `/api/activites/${p}`, { close: true }, 200);
    }
    await admin.envoyer('PATCH', `/api/projets/${b.id}`, { clos: true }, 200);
  }
  journal('Baselines terminées closes');

  const dernier = await calcul(jour);
  journal('Calcul à J');

  // Bilans : fin de chacun des 24 mois de J−24 à J−1.
  const arretes: string[] = [];
  for (let n = -24; n < 0; n++) {
    const date = finDuMois(moisPlus(jour, n));
    await admin.creer('/api/arretes', { nom: `Bilan ${date.slice(0, 7)}`, date_arrete: date });
    arretes.push(date);
  }
  journal('Bilans mensuels');

  return {
    jour,
    projets,
    arretes,
    avertissements: dernier.avertissements,
    comptes: {
      chefProgramme: chefProgramme.login,
      costManager: costManager.login,
      chefsBl: GROUPES.map((g) => groupes.get(g)!.chef.login),
    },
    personnes: dims.personnes,
  };
}
