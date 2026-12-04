import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { exigerBaseDemoBl, urlBaseDemoBl } from '../src/demo/base.js';
import { motDePasseDemo } from '../src/demo/remplir.js';
import { remplirDemoBl, type ResumeDemoBl } from '../src/demo/remplir-bl.js';
import { resetDb, testConfig, testDbUrl } from './helpers.js';

/**
 * Jeu de démonstration BL (D-351). Le jeu est rempli une seule fois pour le jour J d'essai ; DBL-15 et DBL-16
 * remplissent à nouveau et passent donc en dernier. Valeurs attendues recopiées de D-351 (2).
 */
const J = '2027-03-17';
const J2 = '2028-08-31';

type Ligne = Record<string, unknown>;
type Element = {
  wbs: string;
  nom: string;
  type: string;
  mode?: string;
  avancement?: number | null;
  close?: boolean;
  charge_vendue?: number | null;
  charge_assignee?: number;
  reste_a_faire?: number;
  debut_planifie?: string | null;
  fin_planifiee?: string | null;
  drapeaux: string[];
  otp?: string | null;
  otp_effectif?: string | null;
};
type Gantt = {
  projet: { code: string; debut_planifie: string; fin_planifiee: string };
  elements: Element[];
  dependances: {
    predecesseur_id: number;
    successeur_id: number;
    type: string;
    delai: number;
    drapeaux: string[];
  }[];
};

let pool: pg.Pool;
let app: ReturnType<typeof buildApp>;
let resume: ResumeDemoBl;

async function remplir(jour: string): Promise<ResumeDemoBl> {
  if (app) await app.close();
  await resetDb(pool);
  app = buildApp({ pool, config: testConfig(), aujourdhui: () => jour });
  await app.ready();
  await creerAdminDeDeveloppement(pool, { nodeEnv: 'development' }, { warn: () => undefined });
  return remplirDemoBl(app, { jour });
}

async function cookieDe(login: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifiant: login, mot_de_passe: motDePasseDemo(login) },
  });
  expect(res.statusCode, `connexion ${login}`).toBe(200);
  const c = res.cookies.find((x) => x.name === 'session')!;
  return `${c.name}=${c.value}`;
}

async function lireApi<T>(url: string, login = 'admin'): Promise<T> {
  const res = await app.inject({ method: 'GET', url, headers: { cookie: await cookieDe(login) } });
  expect(res.statusCode, url).toBe(200);
  return res.json() as T;
}

const lire = async (sql: string): Promise<Ligne[]> => (await pool.query<Ligne>(sql)).rows;
const gantt = (id: number): Promise<Gantt> => lireApi<Gantt>(`/api/projets/${id}/gantt`);
const parNom = (g: Gantt, nom: string): Element => g.elements.find((e) => e.nom === nom)!;

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: testDbUrl() });
  resume = await remplir(J);
}, 180000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
});

describe('Jeu de démonstration BL (D-351)', () => {
  it('DBL-1 : comptes et rôles, connexion de chaque compte', async () => {
    const users = await lire('SELECT login, role, est_ressource FROM utilisateur ORDER BY login');
    expect(users).toHaveLength(14);
    expect(users.filter((u) => u.est_ressource)).toHaveLength(10);
    const sans = users.filter((u) => !u.est_ressource).map((u) => [u.login, u.role]);
    expect(sans).toEqual([
      ['admin', 'administrateur'],
      ['chef1', 'chef_de_projet'],
      ['chef2', 'chef_de_projet'],
      ['leader', 'leader_metier'],
    ]);
    expect(users.filter((u) => u.est_ressource).map((u) => [u.login, u.role])).toEqual(
      ['log1', 'log2', 'log3', 'log4', 'sys1', 'sys2', 'sys3', 'val1', 'val2', 'val3'].map((l) => [
        l,
        'ressource',
      ]),
    );
    for (const u of users) await cookieDe(String(u.login));
  });

  it('DBL-2 : équipes, effectifs, capacité et affectations à 100 %', async () => {
    const equipes = await lire(
      `SELECT e.nom, array_agg(u.login ORDER BY u.login) AS logins
       FROM equipe e JOIN utilisateur u ON u.equipe_id = e.id GROUP BY e.nom ORDER BY e.nom`,
    );
    expect(equipes.map((e) => [e.nom, e.logins])).toEqual([
      ['Logiciel', ['log1', 'log2', 'log3', 'log4']],
      ['Système', ['sys1', 'sys2', 'sys3']],
      ['Validation', ['val1', 'val2', 'val3']],
    ]);
    expect(await lire('SELECT id FROM equipe')).toHaveLength(3);
    expect(
      await lire('SELECT id FROM utilisateur WHERE equipe_id IS NULL AND est_ressource'),
    ).toEqual([]);
    expect(await lire('SELECT id FROM utilisateur WHERE est_ressource AND capacite <> 1')).toEqual(
      [],
    );
    const aff = await lire('SELECT taux::float AS taux FROM affectation_projet');
    expect(aff).toHaveLength(30);
    expect(aff.every((a) => a.taux === 100)).toBe(true);
  });

  it('DBL-3 : taux fixes de 550 à 750 € par jour', async () => {
    const taux = await lire(
      `SELECT u.login, t.montant::float AS montant, t.fin::text AS fin
       FROM taux_journalier t JOIN utilisateur u ON u.id = t.utilisateur_id ORDER BY u.login`,
    );
    expect(taux.map((t) => [t.login, t.montant])).toEqual([
      ['log1', 550],
      ['log2', 600],
      ['log3', 650],
      ['log4', 700],
      ['sys1', 650],
      ['sys2', 700],
      ['sys3', 750],
      ['val1', 580],
      ['val2', 620],
      ['val3', 680],
    ]);
    expect(taux.every((t) => t.fin === null)).toBe(true);
    const montants = taux.map((t) => t.montant as number);
    expect(Math.min(...montants)).toBe(550);
    expect(Math.max(...montants)).toBe(750);
  });

  it("DBL-4 : congés de fin d'année", async () => {
    const abs = await lire(
      `SELECT u.login, a.debut::text AS debut, a.fin::text AS fin, a.portion, a.motif
       FROM absence a JOIN utilisateur u ON u.id = a.ressource_id ORDER BY u.login, a.debut`,
    );
    expect(abs).toHaveLength(30);
    for (const login of ['log1', 'sys2', 'val3']) {
      expect(abs.filter((a) => a.login === login).map((a) => [a.debut, a.fin])).toEqual([
        ['2026-12-24', '2026-12-31'],
        ['2027-12-24', '2027-12-31'],
        ['2028-12-24', '2028-12-31'],
      ]);
    }
    expect(abs.every((a) => a.portion === 'journee' && a.motif === 'conge')).toBe(true);
  });

  it('DBL-5 : structure des trois projets, liens, modes, ordre', async () => {
    const projets = await lire(
      `SELECT p.id, p.code, u.login AS chef FROM projet p JOIN utilisateur u ON u.id = p.chef_id ORDER BY p.code`,
    );
    expect(projets.map((p) => [p.code, p.chef])).toEqual([
      ['BL1', 'chef1'],
      ['BL2', 'chef2'],
      ['BL3', 'chef1'],
    ]);
    const attendu: Record<string, string[]> = {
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
    for (const p of projets) {
      const g = await gantt(p.id as number);
      const bl1 = p.code === 'BL1';
      for (const [phase, noms] of Object.entries(attendu)) {
        const wbs = parNom(g, phase).wbs;
        // D-362 : « Essais unitaires » supprimée de BL1 après la référence.
        const prevus = bl1 ? noms.filter((n) => n !== 'Essais unitaires') : noms;
        expect(g.elements.filter((e) => e.wbs.startsWith(`${wbs}.`)).map((e) => e.nom)).toEqual(
          prevus,
        );
      }
      expect(g.elements).toHaveLength(bl1 ? 17 : 18);
      expect(g.dependances).toHaveLength(bl1 ? 15 : 16);
      expect(g.dependances.every((d) => d.type === 'FD')).toBe(true);
      const recette = parNom(g, 'Recette finale');
      expect(recette.mode).toBe('ALAP');
      expect(g.elements.filter((e) => e.mode === 'ALAP')).toHaveLength(1);
      expect(
        g.elements.filter((e) => e.type === 'activite' && !['ALAP', 'ASAP'].includes(e.mode!)),
      ).toEqual([]);
      expect(g.dependances.filter((d) => d.delai !== 0)).toEqual([]);
      if (bl1) {
        expect(g.elements.some((e) => e.nom === 'Essais unitaires')).toBe(false);
        expect(parNom(g, "Essais d'intégration").wbs).toBe('3.2');
        const ids = await lire(
          `SELECT id, nom FROM element WHERE projet_id = ${p.id} AND nom IN ('Plan de validation', 'Essais d''intégration')`,
        );
        const idDe = (nom: string): number => ids.find((i) => i.nom === nom)!.id as number;
        // lien FD sans délai Validation 1 → Validation 3, pour garder la chaîne
        expect(
          g.dependances
            .filter((d) => d.predecesseur_id === idDe('Plan de validation'))
            .map((d) => [d.successeur_id, d.type, d.delai]),
        ).toEqual([[idDe("Essais d'intégration"), 'FD', 0]]);
      }
    }
    const ordre = await lire('SELECT code FROM projet ORDER BY rang, id');
    expect(ordre.map((o) => o.code)).toEqual(['BL2', 'BL1', 'BL3']);
  });

  it('DBL-6 : dates de début et de fin relatives à J (2027-03-17)', async () => {
    const projets = await lire(
      'SELECT id, code, date_debut::text AS debut FROM projet ORDER BY code',
    );
    expect(projets.map((p) => [p.code, p.debut])).toEqual([
      ['BL1', '2026-06-17'],
      ['BL2', '2027-01-18'],
      ['BL3', '2027-06-17'],
    ]);
    const attendu: Record<string, [string, string]> = {
      BL1: ['2026-06-17', '2027-09-17'],
      BL2: ['2027-01-18', '2028-06-16'],
      BL3: ['2027-06-17', '2029-03-16'],
    };
    for (const p of projets) {
      const g = await gantt(p.id as number);
      expect([g.projet.debut_planifie, g.projet.fin_planifiee]).toEqual(attendu[p.code as string]);
    }
  });

  it('DBL-7 : charges vendues exactes, terminaison au plus égale au vendu', async () => {
    const attendu: Record<string, { vendu: number; phases: number[]; assigne: number }> = {
      // BL1 (D-362) : Essais unitaires supprimée (vendu −36, assigné −11 × 3), Intégration +10 j assignés
      BL1: { vendu: 564, phases: [150, 270, 144], assigne: 517 },
      BL2: { vendu: 900, phases: [225, 405, 270], assigne: 865 },
      BL3: { vendu: 1200, phases: [300, 540, 360], assigne: 1150 },
    };
    const projets = await lire('SELECT id, code FROM projet ORDER BY code');
    for (const p of projets) {
      const g = await gantt(p.id as number);
      const a = attendu[p.code as string]!;
      const feuilles = g.elements.filter((e) => e.wbs.includes('.'));
      expect(feuilles.reduce((s, e) => s + (e.charge_vendue ?? 0), 0)).toBe(a.vendu);
      expect(feuilles.reduce((s, e) => s + (e.charge_assignee ?? 0), 0)).toBe(a.assigne);
      for (const [i, phase] of ['Système', 'Logiciel', 'Validation'].entries()) {
        expect(parNom(g, phase).charge_vendue).toBe(a.phases[i]);
      }
      for (const e of feuilles) {
        // seule exception : « Intégration » de BL1 (58 assignés pour 54 vendus, D-362)
        if (p.code === 'BL1' && e.nom === 'Intégration') {
          expect([e.charge_assignee, e.charge_vendue]).toEqual([58, 54]);
          continue;
        }
        expect(e.charge_assignee!).toBeLessThanOrEqual(e.charge_vendue!);
      }
      // au niveau de la phase Logiciel et du projet : dans le budget
      const logiciel = parNom(g, 'Logiciel');
      const sousLogiciel = g.elements.filter((e) => e.wbs.startsWith(`${logiciel.wbs}.`));
      expect(sousLogiciel.reduce((s, e) => s + (e.charge_assignee ?? 0), 0)).toBeLessThanOrEqual(
        logiciel.charge_vendue!,
      );
      expect(feuilles.reduce((s, e) => s + (e.charge_assignee ?? 0), 0)).toBeLessThanOrEqual(
        a.vendu,
      );
    }
  });

  it('DBL-8 : avancements de BL1 et de BL2', async () => {
    const [bl1, bl2, bl3] = (await lire('SELECT id FROM projet ORDER BY code')).map(
      (p) => p.id as number,
    );
    const g1 = await gantt(bl1!);
    expect(['Système', 'Logiciel', 'Validation'].map((n) => parNom(g1, n).avancement)).toEqual([
      90, 69.2, 10,
    ]);
    const attendu: [string, number, boolean][] = [
      ['Analyse des besoins', 100, true],
      ['Spécification système', 100, true],
      ['Architecture système', 100, true],
      ['Modélisation', 100, true],
      ['Revue système', 50, false],
      ['Conception logicielle', 100, true],
      ['Développement du noyau', 100, true],
      ['Développement des interfaces', 100, true],
      ['Intégration', 50, false],
      ['Documentation logicielle', 0, false],
      ['Plan de validation', 40, false],
      ["Essais d'intégration", 0, false],
      ['Essais système', 0, false],
      ['Recette finale', 0, false],
    ];
    expect(attendu.map(([n]) => [n, parNom(g1, n).avancement, parNom(g1, n).close])).toEqual(
      attendu.map(([n, av, close]) => [n, av, close]),
    );
    const g2 = await gantt(bl2!);
    expect(parNom(g2, 'Système').avancement).toBe(30);
    expect(parNom(g2, 'Analyse des besoins').avancement).toBe(100);
    expect(parNom(g2, 'Spécification système').avancement).toBe(50);
    expect(parNom(g2, 'Spécification système').reste_a_faire).toBe(21);
    for (const n of ['Logiciel', 'Validation']) expect(parNom(g2, n).avancement).toBe(0);
    const g3 = await gantt(bl3!);
    for (const n of ['Système', 'Logiciel', 'Validation']) expect(parNom(g3, n).avancement).toBe(0);
  });

  it("DBL-9 : feuilles validées jusqu'à la semaine dernière, semaine en cours en brouillon", async () => {
    const feuilles = await lire(
      `SELECT statut, min(lundi)::text AS premier, max(lundi)::text AS dernier, count(*)::int AS n
       FROM feuille_temps GROUP BY statut ORDER BY statut`,
    );
    expect(feuilles).toEqual([
      { statut: 'brouillon', premier: '2027-03-15', dernier: '2027-03-15', n: 3 },
      { statut: 'validee', premier: '2026-06-15', dernier: '2027-03-08', n: 153 },
    ]);
    const futur = await lire(`SELECT id FROM imputation WHERE jour > DATE '2027-03-16'`);
    expect(futur).toEqual([]);
    const sansValidation = await lire(
      `SELECT f.id FROM feuille_temps f WHERE f.statut = 'validee'
         AND NOT EXISTS (SELECT 1 FROM validation_feuille v WHERE v.feuille_id = f.id)`,
    );
    expect(sansValidation).toEqual([]);
    const brouillons = await lire(
      `SELECT count(*)::int AS n FROM validation_feuille v JOIN feuille_temps f ON f.id = v.feuille_id
       WHERE f.statut = 'brouillon'`,
    );
    expect(brouillons).toEqual([{ n: 0 }]);
  });

  it('DBL-10 : deux arrêtés aux fins des deux derniers mois', async () => {
    expect(resume.arretes).toEqual(['2027-01-31', '2027-02-28']);
    const liste =
      await lireApi<{ id: number; nom: string; date_arrete: string; auteur: { nom: string } }[]>(
        '/api/arretes',
      );
    expect(liste.map((a) => [a.nom, a.date_arrete])).toEqual([
      ['Bilan 2027-02', '2027-02-28'],
      ['Bilan 2027-01', '2027-01-31'],
    ]);
    const attendu: Record<string, [number, number]> = {
      'Bilan 2027-01': [307.7, 15],
      'Bilan 2027-02': [307.7, 45],
    };
    for (const a of liste) {
      const d = await lireApi<{
        projets: { projet_id: number; code: string; non_recalcule: boolean }[];
        mesures: { projet_id: number; realise: number }[];
      }>(`/api/arretes/${a.id}?debut=2026-06`);
      expect(d.projets.map((p) => [p.code, p.non_recalcule])).toEqual([
        ['BL1', false],
        ['BL2', false],
      ]);
      const realise = (code: string): number =>
        Math.round(
          d.mesures
            .filter((m) => m.projet_id === d.projets.find((p) => p.code === code)!.projet_id)
            .reduce((s, m) => s + m.realise, 0) * 100,
        ) / 100;
      expect([realise('BL1'), realise('BL2')]).toEqual(attendu[a.nom]);
    }
  });

  it('DBL-11 : références « Initiale », BL1 avec écarts, BL2 sans écart', async () => {
    const [bl1, bl2] = (await lire('SELECT id FROM projet ORDER BY code')).map(
      (p) => p.id as number,
    );
    type Ecarts = {
      projets: {
        code: string;
        charge_reference: number;
        charge_actuelle: number;
        ecart_charge: number;
        fin_reference: string;
        fin_actuelle: string;
        elements: {
          wbs: string;
          nom: string;
          etat: string;
          ecart_charge: number | null;
          ecart_fin: number | null;
          charge_actuelle: number;
        }[];
      }[];
    };
    for (const id of [bl1!, bl2!]) {
      const refs = await lireApi<{ id: number; nom: string }[]>(`/api/projets/${id}/references`);
      expect(refs.map((r) => r.nom)).toEqual(['Initiale']);
    }
    const r1 = (await lireApi<{ id: number }[]>(`/api/projets/${bl1}/references`))[0]!.id;
    const e1 = (await lireApi<Ecarts>(`/api/ecarts?projet=${bl1}&reference=${r1}`)).projets[0]!;
    expect([e1.code, e1.charge_reference, e1.charge_actuelle, e1.ecart_charge]).toEqual([
      'BL1',
      540,
      517,
      -23,
    ]);
    expect([e1.fin_reference, e1.fin_actuelle]).toEqual(['2027-09-17', '2027-09-17']);
    // D-362 : une sous-activité retirée (Essais unitaires), +10 j sur Intégration, aucune sous-activité nouvelle
    expect(e1.elements.filter((e) => e.etat === 'nouvelle')).toEqual([]);
    expect(e1.elements.filter((e) => e.etat === 'retiree').map((e) => e.nom)).toEqual([
      'Essais unitaires',
    ]);
    expect(
      e1.elements
        .filter(
          (e) =>
            e.etat === 'commune' &&
            e.ecart_charge &&
            e.nom !== 'Logiciel' &&
            e.nom !== 'Validation' &&
            e.nom !== 'BL1',
        )
        .map((e) => [e.nom, e.ecart_charge]),
    ).toEqual([['Intégration', 10]]);
    expect(e1.elements.some((e) => (e.ecart_fin ?? 0) !== 0)).toBe(true);
    const r2 = (await lireApi<{ id: number }[]>(`/api/projets/${bl2}/references`))[0]!.id;
    const e2 = (await lireApi<Ecarts>(`/api/ecarts?projet=${bl2}&reference=${r2}`)).projets[0]!;
    expect([e2.code, e2.charge_reference, e2.charge_actuelle, e2.ecart_charge]).toEqual([
      'BL2',
      865,
      865,
      0,
    ]);
    expect([e2.fin_reference, e2.fin_actuelle]).toEqual(['2028-06-16', '2028-06-16']);
    expect(
      e2.elements.filter((e) => e.etat !== 'commune' || e.ecart_charge || e.ecart_fin),
    ).toEqual([]);
  });

  it('DBL-12 : un OTP par projet', async () => {
    const projets = await lire('SELECT id, code, otp FROM projet ORDER BY code');
    expect(projets.map((p) => [p.code, p.otp])).toEqual([
      ['BL1', 'OTP-BL1'],
      ['BL2', 'OTP-BL2'],
      ['BL3', 'OTP-BL3'],
    ]);
    expect(await lire('SELECT id FROM activite WHERE otp IS NOT NULL')).toEqual([]);
  });

  it('DBL-13 : aucun cas dégradé après le calcul global', async () => {
    for (const p of await lire('SELECT id FROM projet ORDER BY code')) {
      const g = await gantt(p.id as number);
      expect(g.elements.filter((e) => e.drapeaux.length > 0)).toEqual([]);
      expect(g.dependances.filter((d) => d.drapeaux.length > 0)).toEqual([]);
    }
    expect(resume.avertissements).toEqual([]);
    type Charge = {
      disponibles: { ressource_id: number; mois: string; disponible: number }[];
      lignes: { ressource_id: number; mois: string; reel: number; planifie: number }[];
    };
    let paires = 0;
    for (const debut of ['2026-06', '2027-06', '2028-06']) {
      const c = await lireApi<Charge>(`/api/charge?debut=${debut}`);
      const dispo = new Map(
        c.disponibles.map((d) => [`${d.ressource_id}|${d.mois}`, d.disponible]),
      );
      const somme = new Map<string, number>();
      for (const l of c.lignes) {
        const k = `${l.ressource_id}|${l.mois}`;
        somme.set(k, (somme.get(k) ?? 0) + l.reel + l.planifie);
      }
      for (const [k, v] of somme) {
        expect(v, `${debut} ${k}`).toBeLessThanOrEqual((dispo.get(k) ?? 0) + 0.001);
        paires++;
      }
    }
    expect(paires).toBeGreaterThan(100);
    const dernier = await lireApi<{ dernier: { d0: string }; nombre_projets: number }>(
      '/api/calcul/dernier',
      'chef1',
    );
    expect(dernier.dernier.d0).toBe(J);
    expect(dernier.nombre_projets).toBe(3);
  });

  it('DBL-14 : garde du nom de base', () => {
    expect(urlBaseDemoBl('postgres://u:p@h:5432/planersource')).toBe(
      'postgres://u:p@h:5432/planersource_demo_bl',
    );
    expect(() => exigerBaseDemoBl('postgres://u:p@h:5432/planersource_demo_bl')).not.toThrow();
    for (const nom of [
      'planersource',
      'planersource_demo',
      'planersource_test',
      'planersource_demo_bl_x',
    ]) {
      expect(() => exigerBaseDemoBl(`postgres://u:p@h:5432/${nom}`), nom).toThrow(/_demo_bl/);
    }
  });

  it('DBL-15 : autre jour J (2028-08-31), dates relatives', async () => {
    const r = await remplir(J2);
    expect(r.arretes).toEqual(['2028-06-30', '2028-07-31']);
    expect(r.avertissements).toEqual([]);
    const projets = await lire('SELECT id, code FROM projet ORDER BY code');
    const attendu: Record<string, [string, string]> = {
      BL1: ['2027-11-30', '2029-02-28'],
      BL2: ['2028-06-30', '2029-11-30'],
      BL3: ['2028-11-30', '2030-08-30'],
    };
    for (const p of projets) {
      const g = await gantt(p.id as number);
      expect([g.projet.debut_planifie, g.projet.fin_planifiee]).toEqual(attendu[p.code as string]);
      expect(g.elements.filter((e) => e.drapeaux.length > 0)).toEqual([]);
    }
    expect(await lire('SELECT id FROM absence')).toHaveLength(30);
    expect(
      (await lire(`SELECT min(debut)::text AS d, max(fin)::text AS f FROM absence`))[0],
    ).toEqual({
      d: '2027-12-24',
      f: '2029-12-31',
    });
    const g1 = await gantt(projets[0]!.id as number);
    expect(['Système', 'Logiciel', 'Validation'].map((n) => parNom(g1, n).avancement)).toEqual([
      90, 69.2, 10,
    ]);
    const g2 = await gantt(projets[1]!.id as number);
    expect(parNom(g2, 'Système').avancement).toBe(31.43);
    const refs = await lireApi<{ id: number }[]>(`/api/projets/${projets[1]!.id}/references`);
    const e2 = await lireApi<{
      projets: {
        elements: { etat: string; ecart_charge: number | null; ecart_fin: number | null }[];
      }[];
    }>(`/api/ecarts?projet=${projets[1]!.id}&reference=${refs[0]!.id}`);
    expect(
      e2.projets[0]!.elements.filter((e) => e.etat !== 'commune' || e.ecart_charge || e.ecart_fin),
    ).toEqual([]);
  });

  it('DBL-16 : deux lancements à la même date J donnent le même contenu', async () => {
    async function empreinte(): Promise<string> {
      const gantts: Gantt[] = [];
      for (const p of await lire('SELECT id FROM projet ORDER BY id'))
        gantts.push(await gantt(p.id as number));
      return JSON.stringify({
        gantts,
        imputations: await lire(
          'SELECT assignation_id, jour::text, charge::float FROM imputation ORDER BY assignation_id, jour',
        ),
        feuilles: await lire(
          'SELECT ressource_id, lundi::text, statut FROM feuille_temps ORDER BY ressource_id, lundi',
        ),
        validations: await lire(
          'SELECT feuille_id, projet_id, validateur_id, date::text FROM validation_feuille ORDER BY feuille_id, projet_id',
        ),
        absences: await lire(
          'SELECT ressource_id, debut::text, fin::text FROM absence ORDER BY ressource_id, debut',
        ),
        taux: await lire(
          'SELECT utilisateur_id, montant::float, debut::text FROM taux_journalier ORDER BY utilisateur_id',
        ),
        arretes: (
          await lireApi<{ id: number; nom: string; date_arrete: string }[]>('/api/arretes')
        ).map((a) => [a.id, a.nom, a.date_arrete]),
        references: await lire('SELECT projet_id, nom FROM reference ORDER BY projet_id, id'),
      });
    }
    await remplir(J);
    const premiere = await empreinte();
    await remplir(J);
    const seconde = await empreinte();
    expect(premiere.length).toBeGreaterThan(10000);
    expect(seconde).toBe(premiere);
  }, 120_000);
});
