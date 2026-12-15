import { createHash } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { exigerBaseDemoProgramme, urlBaseDemoProgramme } from '../src/demo/base.js';
import { motDePasseDemo } from '../src/demo/remplir.js';
import {
  dimensionsProgramme,
  remplirDemoProgramme,
  type ResumeDemoProgramme,
} from '../src/demo/remplir-programme.js';
import { resetDb, testConfig, testDbUrl } from './helpers.js';

/**
 * Jeu de démonstration « grand projet » (D-427), taille réduite. Rempli une seule fois pour le jour J d'essai ;
 * DPG-17 remplit à nouveau et passe en dernier. Valeurs attendues recopiées de D-427.
 */
const J = '2027-03-17';
const LUNDI_J = '2027-03-15';

type Ligne = Record<string, unknown>;

let pool: pg.Pool;
let app: ReturnType<typeof buildApp>;
let resume: ResumeDemoProgramme;

async function remplir(): Promise<ResumeDemoProgramme> {
  if (app) await app.close();
  await resetDb(pool);
  app = buildApp({ pool, config: testConfig(), aujourdhui: () => J });
  await app.ready();
  await creerAdminDeDeveloppement(pool, { nodeEnv: 'development' }, { warn: () => undefined });
  return remplirDemoProgramme(app, pool, { jour: J, taille: 'reduite' });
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

async function lireApi<T>(url: string): Promise<T> {
  const res = await app.inject({
    method: 'GET',
    url,
    headers: { cookie: await cookieDe('admin') },
  });
  expect(res.statusCode, url).toBe(200);
  return res.json() as T;
}

const lire = async (sql: string, params: unknown[] = []): Promise<Ligne[]> =>
  (await pool.query<Ligne>(sql, params)).rows;

/** Ajoute n mois à un jour, jour du mois gardé (ramené au dernier jour du mois). */
function moisPlus(jour: string, n: number): string {
  const [a, m, j] = jour.split('-').map(Number) as [number, number, number];
  const total = a * 12 + (m - 1) + n;
  const an = Math.floor(total / 12);
  const mois = total % 12;
  const dernier = new Date(Date.UTC(an, mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(an, mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}
const ouvreApres = (jour: string): string => {
  const d = new Date(`${jour}T00:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: testDbUrl() });
  resume = await remplir();
}, 600_000);

afterAll(async () => {
  if (app) await app.close();
  await pool.end();
});

describe('demo-programme (D-427)', () => {
  it('DPG-1 dimensions des tailles complète et réduite', () => {
    const c = dimensionsProgramme('complete');
    expect(c.groupe).toEqual({ systeme: 10, logiciel: [20, 20, 20], validation: [13, 13, 14] });
    expect(c.parGroupe).toBe(110);
    expect(c.groupes).toBe(3);
    expect(c.coreTeam).toBe(10);
    expect(c.personnes).toBe(340);
    expect(c.equipes).toBe(22);
    const r = dimensionsProgramme('reduite');
    expect(r.groupe).toEqual({ systeme: 2, logiciel: [2, 2, 2], validation: [2, 2, 2] });
    expect(r.parGroupe).toBe(14);
    expect(r.personnes).toBe(52);
    expect(r.equipes).toBe(22);
  });

  it('DPG-2 comptes et rôles', async () => {
    const us = await lire(
      `SELECT login, u.nom AS nom, role, est_ressource, capacite::float AS capacite, e.nom AS equipe
         FROM utilisateur u LEFT JOIN equipe e ON e.id = u.equipe_id WHERE login <> 'admin'`,
    );
    expect(us).toHaveLength(52);
    expect(us.every((u) => u.est_ressource === true && u.capacite === 1)).toBe(true);
    expect(new Set(us.map((u) => u.login)).size).toBe(52);
    expect(new Set(us.map((u) => u.nom)).size).toBe(52);
    expect(us.filter((u) => u.equipe === 'Core team')).toHaveLength(10);
    const parRole = (r: string) => us.filter((u) => u.role === r).map((u) => u.login as string);
    expect(parRole('chef_de_projet').sort()).toEqual(
      [resume.comptes.chefProgramme, ...resume.comptes.chefsBl].sort(),
    );
    expect(resume.comptes.chefsBl).toHaveLength(3);
    expect(parRole('administrateur')).toEqual([resume.comptes.costManager]);
    expect(parRole('leader_metier')).toHaveLength(2);
    const equipes = await lire('SELECT nom FROM equipe');
    expect(equipes).toHaveLength(22);
    await cookieDe(resume.comptes.chefsBl[0]!);
  });

  it('DPG-3 projets, clôtures et dates de début', async () => {
    const ps = await lire(
      `SELECT p.code, p.clos, p.date_debut::text AS debut, pa.code AS parent, u.login AS chef
         FROM projet p LEFT JOIN projet pa ON pa.id = p.parent_id
         LEFT JOIN utilisateur u ON u.id = p.chef_id ORDER BY p.code`,
    );
    expect(ps.map((p) => p.code)).toEqual([
      'BL1',
      'BL2',
      'BL3',
      'BL4',
      'BL5',
      'HORIZON',
      'PILOTAGE',
    ]);
    const p = (code: string) => ps.find((x) => x.code === code)!;
    expect(p('HORIZON').parent).toBeNull();
    expect(p('HORIZON').chef).toBe(resume.comptes.chefProgramme);
    for (const c of ['PILOTAGE', 'BL1', 'BL2', 'BL3', 'BL4', 'BL5']) {
      expect(p(c).parent).toBe('HORIZON');
    }
    expect(ps.filter((x) => x.clos).map((x) => x.code)).toEqual(['BL1', 'BL2']);
    const ouvertes = await lire(
      `SELECT count(*)::int AS n FROM activite a JOIN element e ON e.id = a.id
         JOIN projet p ON p.id = e.projet_id
        WHERE p.code IN ('BL1', 'BL2') AND NOT a.close`,
    );
    expect(ouvertes[0]!.n).toBe(0);
    const decalages: Record<string, number> = { BL1: -24, BL2: -18, BL3: -10, BL4: -6, BL5: -2 };
    for (const [code, n] of Object.entries(decalages)) {
      expect(p(code).debut, code).toBe(ouvreApres(moisPlus(J, n)));
    }
  });

  it('DPG-4 trois BL en parallèle à J', async () => {
    for (const code of ['BL3', 'BL4', 'BL5']) {
      const g = await lireApi<{ projet: { debut_planifie: string; fin_planifiee: string } }>(
        `/api/projets/${resume.projets[code]}/gantt`,
      );
      expect(g.projet.debut_planifie < J, code).toBe(true);
      expect(g.projet.fin_planifiee > J, code).toBe(true);
    }
  });

  it('DPG-5 structure de chaque BL', async () => {
    for (const code of ['BL1', 'BL2', 'BL3', 'BL4', 'BL5']) {
      const id = resume.projets[code];
      const jalons = await lire(
        `SELECT j.type FROM jalon j JOIN element e ON e.id = j.id WHERE e.projet_id = $1`,
        [id],
      );
      expect(jalons, code).toHaveLength(6);
      expect(jalons.every((j) => j.type === 'fixe')).toBe(true);
      const feuilles = await lire(
        `SELECT a.id, a.mode FROM activite a JOIN element e ON e.id = a.id WHERE e.projet_id = $1
            AND NOT EXISTS (SELECT 1 FROM element c WHERE c.parent_id = a.id)`,
        [id],
      );
      expect(feuilles, code).toHaveLength(50);
      expect(feuilles.every((f) => f.mode === 'REGUL')).toBe(true);
      const ass = await lire(
        `SELECT s.activite_id, s.taux::float AS taux, s.charge_depuis_taux, count(*) OVER (PARTITION BY s.activite_id)::int AS n
           FROM assignation s WHERE s.projet_id = $1`,
        [id],
      );
      expect(ass.every((a) => a.taux === 100 && a.charge_depuis_taux === true)).toBe(true);
      expect(new Set(ass.map((a) => a.activite_id)).size).toBe(50);
      // taille réduite : chaque équipe compte 2 personnes
      expect(ass.every((a) => a.n === 2)).toBe(true);
    }
  });

  it('DPG-6 une tâche par personne et par jour', async () => {
    const r = await lire(
      `SELECT s.ressource_id, i.jour, count(*)::int AS n, sum(i.charge)::float AS c
         FROM imputation i JOIN assignation s ON s.id = i.assignation_id
        GROUP BY 1, 2 HAVING count(*) > 1 OR sum(i.charge) > 1`,
    );
    expect(r).toEqual([]);
    const total = await lire('SELECT count(*)::int AS n FROM imputation');
    expect(total[0]!.n).toBeGreaterThan(0);
  });

  it('DPG-7 jours imputés : ouvrés, hors absences, avant J', async () => {
    const nonOuvres = await lire(
      `SELECT i.jour FROM imputation i
        WHERE EXTRACT(ISODOW FROM i.jour) > 5
           OR i.jour IN (SELECT f.jour FROM calendrier_ferie f JOIN calendrier c ON c.id = f.calendrier_id
                          WHERE c.est_defaut)`,
    );
    expect(nonOuvres).toEqual([]);
    const absences = await lire(
      `SELECT i.id FROM imputation i JOIN assignation s ON s.id = i.assignation_id
         JOIN absence a ON a.ressource_id = s.ressource_id AND a.portion = 'journee'
          AND i.jour BETWEEN a.debut AND a.fin`,
    );
    expect(absences).toEqual([]);
    const futures = await lire(
      `SELECT id FROM imputation WHERE (NOT automatique AND jour >= $1) OR jour > $1`,
      [J],
    );
    expect(futures).toEqual([]);
    const feries = await lire(
      `SELECT count(*)::int AS n FROM calendrier_ferie f JOIN calendrier c ON c.id = f.calendrier_id
        WHERE c.est_defaut`,
    );
    expect(feries[0]!.n).toBeGreaterThan(0);
  });

  it('DPG-8 feuilles validées avant la semaine de J, brouillon ensuite', async () => {
    const manquantes = await lire(
      `SELECT DISTINCT s.ressource_id, date_trunc('week', i.jour)::date AS lundi
         FROM imputation i JOIN assignation s ON s.id = i.assignation_id
       EXCEPT SELECT ressource_id, lundi FROM feuille_temps`,
    );
    expect(manquantes).toEqual([]);
    const f = await lire(`SELECT lundi::text AS lundi, statut FROM feuille_temps`);
    expect(f.length).toBeGreaterThan(0);
    expect(
      f.filter((x) => (x.lundi as string) < LUNDI_J).every((x) => x.statut === 'validee'),
    ).toBe(true);
    expect(f.filter((x) => x.lundi === LUNDI_J).every((x) => x.statut === 'brouillon')).toBe(true);
    expect(f.some((x) => x.lundi === LUNDI_J)).toBe(true);
    const sansValidation = await lire(
      `SELECT f.id FROM feuille_temps f
         JOIN assignation s ON s.ressource_id = f.ressource_id
         JOIN imputation i ON i.assignation_id = s.id AND i.jour BETWEEN f.lundi AND f.lundi + 6
        WHERE f.statut = 'validee'
          AND NOT EXISTS (SELECT 1 FROM validation_feuille v
                           WHERE v.feuille_id = f.id AND v.projet_id = s.projet_id)`,
    );
    expect(sansValidation).toEqual([]);
    const parSoiMeme = await lire(
      `SELECT v.feuille_id FROM validation_feuille v JOIN feuille_temps f ON f.id = v.feuille_id
        WHERE v.validateur_id = f.ressource_id`,
    );
    expect(parSoiMeme).toEqual([]);
  });

  it('DPG-9 réel = somme des imputations, charge = réel + reste', async () => {
    const r = await lire(
      `SELECT s.id FROM assignation s
         LEFT JOIN (SELECT assignation_id, sum(charge) AS r FROM imputation GROUP BY 1) i
           ON i.assignation_id = s.id
        WHERE s.charge_reelle <> COALESCE(i.r, 0) OR s.charge_assignee <> s.charge_reelle + s.reste_a_faire`,
    );
    expect(r).toEqual([]);
  });

  it('DPG-10 deux ans d’historique', async () => {
    const mois = await lire(
      `SELECT DISTINCT to_char(jour, 'YYYY-MM') AS m FROM imputation WHERE jour < $1 ORDER BY 1`,
      [`${J.slice(0, 7)}-01`],
    );
    const attendus = Array.from({ length: 24 }, (_, i) => moisPlus(J, i - 24).slice(0, 7));
    expect(mois.map((x) => x.m)).toEqual(attendus);
  });

  it('DPG-11 références et écart de BL1', async () => {
    const refs = await lire(
      `SELECT p.code, r.nom FROM reference r JOIN projet p ON p.id = r.projet_id ORDER BY p.code, r.id`,
    );
    expect(refs.map((r) => `${r.code} ${r.nom}`)).toEqual([
      'BL1 Initiale',
      'BL1 Replan M6',
      'BL2 Initiale',
      'BL2 Replan M6',
      'BL3 Initiale',
      'BL3 Replan M6',
      'BL4 Initiale',
      'BL5 Initiale',
    ]);
    const initiale = await lire(
      `SELECT r.id FROM reference r WHERE r.projet_id = $1 AND r.nom = 'Initiale'`,
      [resume.projets.BL1],
    );
    const e = await lireApi<{ projets: { code: string; ecart_fin: number | null }[] }>(
      `/api/ecarts?projet=${resume.projets.BL1}&reference=${initiale[0]!.id as number}`,
    );
    const bl1 = e.projets.find((p) => p.code === 'BL1')!;
    expect(bl1.ecart_fin).toBeGreaterThan(0);
  });

  it('DPG-12 bilans mensuels', async () => {
    const a = await lire(`SELECT nom, date_arrete::text AS d FROM arrete ORDER BY date_arrete`);
    const dates = Array.from({ length: 24 }, (_, i) => {
      const [an, m] = moisPlus(J, i - 24)
        .split('-')
        .map(Number) as [number, number];
      return new Date(Date.UTC(an, m, 0)).toISOString().slice(0, 10);
    });
    expect(a.map((x) => x.d)).toEqual(dates);
    expect(a.map((x) => x.nom)).toEqual(dates.map((d) => `Bilan ${d.slice(0, 7)}`));
    expect(resume.arretes).toEqual(dates);
  });

  it('DPG-13 taux revalorisés chaque année', async () => {
    const t = await lire(
      `SELECT utilisateur_id AS ressource_id, debut::text AS debut, fin::text AS fin, montant::float AS m
         FROM taux_journalier ORDER BY utilisateur_id, debut`,
    );
    const parRessource = new Map<unknown, Ligne[]>();
    for (const x of t)
      parRessource.set(x.ressource_id, [...(parRessource.get(x.ressource_id) ?? []), x]);
    expect(parRessource.size).toBe(52);
    const debuts = [moisPlus(J, -24), moisPlus(J, -12), J];
    for (const ps of parRessource.values()) {
      expect(ps.map((p) => p.debut)).toEqual(debuts);
      expect(ps[0]!.fin).toBe(
        new Date(Date.parse(`${debuts[1]}T00:00:00Z`) - 86400000).toISOString().slice(0, 10),
      );
      expect(ps[2]!.fin).toBeNull();
      expect((ps[0]!.m as number) < (ps[1]!.m as number)).toBe(true);
      expect((ps[1]!.m as number) < (ps[2]!.m as number)).toBe(true);
    }
  });

  it('DPG-14 congés en semaines entières, 25 jours par an', async () => {
    const a = await lire(
      `SELECT ressource_id, debut, fin, portion, motif, EXTRACT(ISODOW FROM debut)::int AS dd,
              EXTRACT(ISODOW FROM fin)::int AS df FROM absence`,
    );
    expect(a.length).toBeGreaterThan(0);
    expect(
      a.every((x) => x.portion === 'journee' && x.motif === 'conge' && x.dd === 1 && x.df === 5),
    ).toBe(true);
    for (const an of [2026, 2027]) {
      const jours = await lire(
        `SELECT u.id, count(d)::int AS n FROM utilisateur u
           LEFT JOIN absence a ON a.ressource_id = u.id
           LEFT JOIN LATERAL generate_series(a.debut, a.fin, interval '1 day') d ON EXTRACT(ISODOW FROM d) <= 5
                AND EXTRACT(YEAR FROM d) = $1
          WHERE u.login <> 'admin' GROUP BY u.id`,
        [an],
      );
      expect(
        jours.every((x) => x.n === 25),
        String(an),
      ).toBe(true);
    }
  });

  it('DPG-15 core team en temps restant', async () => {
    const ass = await lire(
      `SELECT u.login, s.imputation_auto, s.imputation_auto_mode, p.code
         FROM assignation s JOIN utilisateur u ON u.id = s.ressource_id
         JOIN equipe e ON e.id = u.equipe_id JOIN projet p ON p.id = s.projet_id
        WHERE e.nom = 'Core team'`,
    );
    expect(ass).toHaveLength(10);
    expect(
      ass.every(
        (a) =>
          a.imputation_auto === true && a.imputation_auto_mode === 'reste' && a.code === 'PILOTAGE',
      ),
    ).toBe(true);
    // chaque jour ouvré non absent de J−24 à J : 1 j automatique
    const manques = await lire(
      `SELECT u.id, d::date AS jour FROM utilisateur u JOIN equipe e ON e.id = u.equipe_id AND e.nom = 'Core team'
         CROSS JOIN generate_series((SELECT date_debut FROM projet WHERE code = 'PILOTAGE'), $1::date, interval '1 day') d
        WHERE EXTRACT(ISODOW FROM d) <= 5
          AND d::date NOT IN (SELECT f.jour FROM calendrier_ferie f JOIN calendrier c ON c.id = f.calendrier_id WHERE c.est_defaut)
          AND NOT EXISTS (SELECT 1 FROM absence a WHERE a.ressource_id = u.id AND d::date BETWEEN a.debut AND a.fin)
          AND NOT EXISTS (SELECT 1 FROM imputation i JOIN assignation s ON s.id = i.assignation_id
                           WHERE s.ressource_id = u.id AND i.jour = d::date AND i.charge = 1 AND i.automatique)`,
      [J],
    );
    expect(manques).toEqual([]);
  });

  it('DPG-16 dernier calcul sans avertissement ni surcharge', async () => {
    expect(resume.avertissements).toEqual([]);
    const r = await lire(
      `SELECT s.ressource_id, t.jour FROM travail_planifie t JOIN assignation s ON s.id = t.assignation_id
        GROUP BY 1, 2 HAVING sum(t.charge) > 1`,
    );
    expect(r).toEqual([]);
    const s = await lire(`SELECT count(*)::int AS n FROM travail_planifie WHERE surcharge`);
    expect(s[0]!.n).toBe(0);
  });

  it('DPG-18 garde du nom de base', () => {
    expect(() => exigerBaseDemoProgramme('postgres://u:p@h:5432/planersource')).toThrow(
      /_demo_programme/,
    );
    expect(() =>
      exigerBaseDemoProgramme('postgres://u:p@h:5432/planersource_demo_programme'),
    ).not.toThrow();
    expect(new URL(urlBaseDemoProgramme('postgres://u:p@h:5432/planersource')).pathname).toBe(
      '/planersource_demo_programme',
    );
  });

  it('DPG-17 rejouable : même empreinte au second remplissage', async () => {
    const empreinte = async () => {
      const parts = await Promise.all([
        lire(`SELECT login, nom, role FROM utilisateur ORDER BY login`),
        lire(`SELECT code, nom, clos FROM projet ORDER BY code`),
        lire(
          `SELECT e.nom, p.code FROM element e JOIN projet p ON p.id = e.projet_id ORDER BY 2, 1`,
        ),
        lire(
          `SELECT u.login, i.jour::text, i.charge::text FROM imputation i
             JOIN assignation s ON s.id = i.assignation_id JOIN utilisateur u ON u.id = s.ressource_id
            ORDER BY 1, 2`,
        ),
      ]);
      return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    };
    const avant = await empreinte();
    resume = await remplir();
    expect(await empreinte()).toBe(avant);
  }, 600_000);
});
