import type { FastifyInstance } from 'fastify';
import { type Corps, jourPlus, motDePasseDemo, type Objet, Session } from './remplir.js';

/**
 * Jeu de démonstration « BL » (D-351) : tout passe par `app.inject`. Le jour J est un paramètre (jamais lu de
 * l'horloge) ; toutes les dates sont relatives à J. Même méthode que `remplirDemo`, base séparée.
 */
export interface OptionsDemoBl {
  /** Jour J du lancement (AAAA-MM-JJ). */
  jour: string;
}

export interface ResumeDemoBl {
  jour: string;
  projets: Record<string, number>;
  arretes: string[];
  /** Avertissements du dernier calcul (`reste_non_pose`) : vide dans un jeu nominal. */
  avertissements: unknown[];
}

type NomEquipe = 'Système' | 'Logiciel' | 'Validation';

const EQUIPES: { nom: NomEquipe; logins: string[]; taux: number[] }[] = [
  { nom: 'Système', logins: ['sys1', 'sys2', 'sys3'], taux: [650, 700, 750] },
  { nom: 'Logiciel', logins: ['log1', 'log2', 'log3', 'log4'], taux: [550, 600, 650, 700] },
  { nom: 'Validation', logins: ['val1', 'val2', 'val3'], taux: [580, 620, 680] },
];

const SOUS_ACTIVITES: Record<NomEquipe, string[]> = {
  Système: [
    'Analyse des besoins',
    'Spécification système',
    'Architecture système',
    'Modélisation',
    'Revue système',
  ],
  Logiciel: [
    'Conception logicielle',
    'Développement du noyau',
    'Développement des interfaces',
    'Intégration',
    'Documentation logicielle',
  ],
  Validation: [
    'Plan de validation',
    'Essais unitaires',
    "Essais d'intégration",
    'Essais système',
    'Recette finale',
  ],
};

/** Par phase : charge vendue d'une sous-activité, charge assignée par ressource, taux d'assignation (%). */
interface Phase {
  vendu: number;
  parRessource: number;
  taux: number;
}

interface SpecProjet {
  code: string;
  chef: 'chef1' | 'chef2';
  /** Décalage du début et de la fin, en mois depuis J. */
  debutMois: number;
  finMois: number;
  phases: Record<NomEquipe, Phase>;
  /** Part de la charge assignée imputée avant J : « plan » = tout le travail planifié avant J (rejeu strict). */
  imputation: Record<string, number | 'plan'>;
}

const PROJETS: SpecProjet[] = [
  {
    code: 'BL1',
    chef: 'chef1',
    debutMois: -9,
    finMois: 6,
    phases: {
      Système: { vendu: 30, parRessource: 9, taux: 50 },
      Logiciel: { vendu: 54, parRessource: 12, taux: 50 },
      Validation: { vendu: 36, parRessource: 11, taux: 50 },
    },
    imputation: {
      'Analyse des besoins': 1,
      'Spécification système': 1,
      'Architecture système': 1,
      Modélisation: 1,
      'Revue système': 0.5,
      'Conception logicielle': 1,
      'Développement du noyau': 1,
      'Développement des interfaces': 1,
      Intégration: 0.5,
      'Plan de validation': 0.4,
    },
  },
  {
    code: 'BL2',
    chef: 'chef2',
    debutMois: -2,
    finMois: 15,
    phases: {
      Système: { vendu: 45, parRessource: 14, taux: 50 },
      Logiciel: { vendu: 81, parRessource: 20, taux: 50 },
      Validation: { vendu: 54, parRessource: 17, taux: 50 },
    },
    imputation: Object.fromEntries(
      Object.values(SOUS_ACTIVITES)
        .flat()
        .map((n) => [n, 'plan' as const]),
    ),
  },
  {
    code: 'BL3',
    chef: 'chef1',
    debutMois: 3,
    finMois: 24,
    phases: {
      Système: { vendu: 60, parRessource: 19, taux: 100 },
      Logiciel: { vendu: 108, parRessource: 26, taux: 100 },
      Validation: { vendu: 72, parRessource: 23, taux: 100 },
    },
    imputation: {},
  },
];

/** Ajoute n mois à un jour AAAA-MM-JJ, en gardant le jour du mois (ramené au dernier jour si besoin). */
export function moisPlus(jour: string, n: number): string {
  const [a, m, j] = jour.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + n;
  const an = Math.floor(total / 12);
  const mois = total % 12;
  const dernier = new Date(Date.UTC(an, mois + 1, 0)).getUTCDate();
  const d = new Date(Date.UTC(an, mois, Math.min(j, dernier)));
  return d.toISOString().slice(0, 10);
}

const jourSemaine = (jour: string): number => new Date(`${jour}T00:00:00Z`).getUTCDay();
/** Jour ouvré (lundi à vendredi) le plus proche vers l'avenir. */
const ouvreApres = (jour: string): string => {
  const w = jourSemaine(jour);
  return w === 6 ? jourPlus(jour, 2) : w === 0 ? jourPlus(jour, 1) : jour;
};
/** Jour ouvré (lundi à vendredi) le plus proche vers le passé. */
const ouvreAvant = (jour: string): string => {
  const w = jourSemaine(jour);
  return w === 6 ? jourPlus(jour, -1) : w === 0 ? jourPlus(jour, -2) : jour;
};
const lundiDe = (jour: string): string => jourPlus(jour, -((jourSemaine(jour) + 6) % 7));
const dernierJourDuMois = (jour: string, decalage: number): string => {
  const [a, m] = moisPlus(jour, decalage).split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};

/** Jeu nominal : aucun retard, aucune surcharge, aucun reliquat, aucun planning non recalculé. */
export async function remplirDemoBl(
  app: FastifyInstance,
  { jour }: OptionsDemoBl,
): Promise<ResumeDemoBl> {
  const admin = await Session.ouvrir(app, 'admin');

  // Équipes et comptes.
  const ressources = new Map<string, Objet>();
  for (const e of EQUIPES) {
    const equipe = await admin.creer('/api/equipes', { nom: e.nom });
    for (const [i, login] of e.logins.entries()) {
      const u = await admin.creer('/api/utilisateurs', {
        login,
        nom: `${e.nom} ${i + 1}`,
        initiales: `${e.nom[0]}${i + 1}`,
        mot_de_passe: motDePasseDemo(login),
        role: 'ressource',
        est_ressource: true,
        equipe_id: equipe.id,
      });
      ressources.set(login, u);
      await admin.creer(`/api/utilisateurs/${u.id}/taux`, {
        debut: moisPlus(jour, -12),
        montant: e.taux[i],
      });
    }
  }
  const chefs = new Map<string, Objet>();
  for (const [login, nom, initiales, role] of [
    ['chef1', 'Chef BL 1', 'C1', 'chef_de_projet'],
    ['chef2', 'Chef BL 2', 'C2', 'chef_de_projet'],
    ['leader', 'Leader métier BL', 'LM', 'leader_metier'],
  ] as const) {
    chefs.set(
      login,
      await admin.creer('/api/utilisateurs', {
        login,
        nom,
        initiales,
        mot_de_passe: motDePasseDemo(login),
        role,
      }),
    );
  }
  const sessions = new Map<string, Session>();
  for (const login of [...chefs.keys(), ...ressources.keys()]) {
    sessions.set(login, await Session.ouvrir(app, login));
  }
  const session = (login: string): Session => sessions.get(login)!;

  // Congés de fin d'année de toutes les ressources, pour chaque fin d'année de la période.
  const debutPeriode = moisPlus(jour, -9);
  const finPeriode = moisPlus(jour, 24);
  for (let an = Number(debutPeriode.slice(0, 4)); `${an}-12-31` <= finPeriode; an++) {
    if (`${an}-12-24` < debutPeriode) continue;
    for (const u of ressources.values()) {
      await admin.creer('/api/absences', {
        ressource_id: u.id,
        debut: `${an}-12-24`,
        fin: `${an}-12-31`,
        portion: 'journee',
        motif: 'conge',
      });
    }
  }

  // Projets.
  interface Cree {
    spec: SpecProjet;
    projet: Objet;
    chef: Session;
    /** nom de sous-activité → activité et assignations (ressource → assignation). */
    feuilles: Map<string, { activite: Objet; assignations: { login: string; ass: Objet }[] }>;
    parents: Map<NomEquipe, Objet>;
  }
  const crees: Cree[] = [];
  const lien = (c: Cree, p: Objet, s: Objet, delai = 0) =>
    c.chef.creer(`/api/projets/${c.projet.id}/dependances`, {
      predecesseur_id: p.id,
      successeur_id: s.id,
      type: 'FD',
      delai,
    });
  const ajouterFeuille = async (c: Cree, equipe: NomEquipe, nom: string, corps: Corps = {}) => {
    const ph = c.spec.phases[equipe];
    const activite = await c.chef.creer(`/api/projets/${c.projet.id}/activites`, {
      nom,
      parent_id: c.parents.get(equipe)!.id,
      charge_vendue: ph.vendu,
      ...corps,
    });
    const assignations: { login: string; ass: Objet }[] = [];
    for (const login of EQUIPES.find((e) => e.nom === equipe)!.logins) {
      const ass = await c.chef.creer(`/api/activites/${activite.id}/assignations`, {
        ressource_id: ressources.get(login)!.id,
        charge_assignee: ph.parRessource,
        taux: ph.taux,
      });
      assignations.push({ login, ass });
    }
    c.feuilles.set(nom, { activite, assignations });
    return activite;
  };

  for (const spec of PROJETS) {
    const projet = await admin.creer('/api/projets', {
      code: spec.code,
      nom: `Projet ${spec.code}`,
      date_debut: ouvreApres(moisPlus(jour, spec.debutMois)),
      chef_id: chefs.get(spec.chef)!.id,
      otp: `OTP-${spec.code}`,
    });
    const c: Cree = {
      spec,
      projet,
      chef: session(spec.chef),
      feuilles: new Map(),
      parents: new Map(),
    };
    for (const u of ressources.values()) {
      await c.chef.creer(`/api/projets/${projet.id}/affectations`, { ressource_id: u.id });
    }
    for (const e of EQUIPES) {
      c.parents.set(
        e.nom,
        await c.chef.creer(`/api/projets/${projet.id}/activites`, { nom: e.nom }),
      );
    }
    for (const e of EQUIPES) {
      for (const [i, nom] of SOUS_ACTIVITES[e.nom].entries()) {
        const derniere = e.nom === 'Validation' && i === 4;
        await ajouterFeuille(
          c,
          e.nom,
          nom,
          derniere ? { mode: 'ALAP', fin_valide: ouvreAvant(moisPlus(jour, spec.finMois)) } : {},
        );
      }
    }
    crees.push(c);
  }

  // Ordre des projets (SPEC §5.10) : BL2 passe avant BL1, pour que le travail restant de BL1 ne décale pas BL2.
  await admin.envoyer(
    'PUT',
    '/api/projets/ordre',
    { parent_id: null, ids: [crees[1]!.projet.id, crees[0]!.projet.id, crees[2]!.projet.id] },
    200,
  );

  const f = (c: Cree, nom: string) => c.feuilles.get(nom)!.activite;
  const liens = async (c: Cree) => {
    const s = SOUS_ACTIVITES.Système;
    const l = SOUS_ACTIVITES.Logiciel;
    const v = SOUS_ACTIVITES.Validation;
    for (let i = 0; i < 4; i++) await lien(c, f(c, s[i]!), f(c, s[i + 1]!));
    await lien(c, f(c, s[1]!), f(c, l[0]!));
    for (let i = 0; i < 4; i++) await lien(c, f(c, l[i]!), f(c, l[i + 1]!));
    await lien(c, f(c, l[1]!), f(c, v[0]!));
    for (let i = 0; i < 4; i++) await lien(c, f(c, v[i]!), f(c, v[i + 1]!));
    await lien(c, f(c, s[4]!), f(c, v[3]!));
    await lien(c, f(c, l[4]!), f(c, v[4]!));
  };
  for (const c of crees) await liens(c);

  const debutCalcul = crees[0]!.projet.date_debut as string;
  const lancerCalcul = (d0: string) => session('chef1').envoyer('POST', '/api/calcul', { d0 }, 200);
  await lancerCalcul(debutCalcul);

  // Références « Initiale » : BL1 et BL2, avant les modifications de BL1.
  for (const c of crees.slice(0, 2)) {
    await c.chef.creer(`/api/projets/${c.projet.id}/references`, { nom: 'Initiale' });
  }

  // BL1 après la référence (D-362) : « Essais unitaires » (non commencée) supprimée avec ses liens, le lien sans
  // délai Plan de validation → Essais d'intégration garde la chaîne ; « Intégration » reçoit +10 j de charge
  // assignée (+2,5 j par ressource), la charge vendue ne change pas.
  const bl1 = crees[0]!;
  const v = SOUS_ACTIVITES.Validation;
  const essais = f(bl1, v[1]!);
  const connexion = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifiant: 'chef1', mot_de_passe: motDePasseDemo('chef1') },
  });
  const cookieChef = connexion.cookies.find((x) => x.name === 'session')!;
  const suppression = await app.inject({
    method: 'DELETE',
    url: `/api/activites/${essais.id}`,
    headers: { cookie: `${cookieChef.name}=${cookieChef.value}` },
  });
  if (suppression.statusCode !== 204) {
    throw new Error(`DELETE activité ${essais.id} : ${suppression.statusCode} ${suppression.body}`);
  }
  bl1.feuilles.delete(v[1]!);
  await lien(bl1, f(bl1, v[0]!), f(bl1, v[2]!));
  for (const { ass } of bl1.feuilles.get(SOUS_ACTIVITES.Logiciel[3]!)!.assignations) {
    const charge = Number(ass.charge_assignee) + 2.5;
    await bl1.chef.envoyer(
      'PATCH',
      `/api/assignations/${ass.id}`,
      { charge_assignee: charge },
      200,
    );
    ass.charge_assignee = charge;
  }

  await lancerCalcul(debutCalcul);

  // Travail réel : jours planifiés antérieurs à J, imputés dans les feuilles de la ressource.
  type Imput = { assignation_id: number; jour: string; charge: number; projet: Cree };
  const parLundi = new Map<string, Map<string, Imput[]>>(); // lundi → login → imputations
  for (const c of crees) {
    if (Object.keys(c.spec.imputation).length === 0) continue;
    const { lignes } = (await c.chef.lire(`/api/projets/${c.projet.id}/travail`)) as {
      lignes: { assignation_id: number; jour: string; charge: number }[];
    };
    for (const [nom, { assignations }] of c.feuilles) {
      const part = c.spec.imputation[nom];
      if (part === undefined) continue;
      for (const { login, ass } of assignations) {
        const plafond =
          part === 'plan' ? Infinity : Math.round(Number(ass.charge_assignee) * part * 100) / 100;
        let cumul = 0;
        for (const l of lignes.filter((x) => x.assignation_id === ass.id && x.jour < jour)) {
          const charge = Math.min(Number(l.charge), Math.round((plafond - cumul) * 100) / 100);
          if (charge <= 0) break;
          cumul += charge;
          const lundi = lundiDe(l.jour);
          const m = parLundi.get(lundi) ?? new Map<string, Imput[]>();
          m.set(login, [
            ...(m.get(login) ?? []),
            { assignation_id: ass.id, jour: l.jour, charge, projet: c },
          ]);
          parLundi.set(lundi, m);
        }
      }
    }
  }
  const lundiJ = lundiDe(jour);
  for (const lundi of [...parLundi.keys()].sort()) {
    for (const [login, imputs] of [...parLundi.get(lundi)!.entries()].sort()) {
      const qui = session(login);
      const parAss = new Map<number, { jour: string; charge: number }[]>();
      for (const i of imputs) {
        parAss.set(i.assignation_id, [...(parAss.get(i.assignation_id) ?? []), i]);
      }
      const rendu = (await qui.envoyer(
        'PUT',
        `/api/feuilles?semaine=${lundi}`,
        {
          lignes: [...parAss.entries()].map(([assignation_id, im]) => ({
            assignation_id,
            imputations: im.map(({ jour: j, charge }) => ({ jour: j, charge })),
          })),
        },
        200,
      )) as unknown as { feuille: { id: number } };
      if (lundi >= lundiJ) continue; // semaine en cours : brouillon
      await qui.envoyer('POST', `/api/feuilles/${rendu.feuille.id}/soumettre`, {}, 200);
      for (const chef of ['chef1', 'chef2'] as const) {
        if (imputs.some((i) => i.projet.spec.chef === chef)) {
          await session(chef).envoyer('POST', `/api/feuilles/${rendu.feuille.id}/valider`, {}, 200);
        }
      }
    }
  }

  // Sous-activités finies de BL1 : « Activité finie ».
  for (const [nom, part] of Object.entries(bl1.spec.imputation)) {
    if (part === 1) {
      await bl1.chef.envoyer('POST', `/api/activites/${f(bl1, nom).id}/finir`, {}, 200);
    }
  }

  const dernierCalcul = (await lancerCalcul(jour)) as unknown as { avertissements: unknown[] };

  // Bilans : fin de chacun des deux derniers mois.
  const arretes: string[] = [];
  for (const decalage of [-2, -1]) {
    const date = dernierJourDuMois(jour, decalage);
    await admin.creer('/api/arretes', { nom: `Bilan ${date.slice(0, 7)}`, date_arrete: date });
    arretes.push(date);
  }

  return {
    jour,
    projets: Object.fromEntries(crees.map((c) => [c.spec.code, c.projet.id])),
    arretes,
    avertissements: dernierCalcul.avertissements,
  };
}
