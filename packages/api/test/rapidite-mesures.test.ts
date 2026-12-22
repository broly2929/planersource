// Lot rapidite-2 (D-480) : VOL-4 à VOL-9. Mesures, coûts, bilans, Mes tâches et planning d'une ressource donnent les
// mêmes valeurs que l'ancien calcul (`reference-mesures.ts`), sans lire une ligne par jour ni refaire un parcours
// d'ancêtres par ligne.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enregistrerArrete } from '../src/arretes/photo.js';
import { lireChargeFine } from '../src/charge/donnees.js';
import { etendreChargeFine, lireCoutsFins } from '../src/charge/lecture-mesures.js';
import { mesurerPaire, valoriserPaire } from '../src/charge/mesures.js';
import type { Db } from '../src/db/erreurs.js';
import { lireLignesRetenues, lireMesTaches } from '../src/planning/mes-taches.js';
import { listerMois } from '../src/planning/plan-de-charge.js';
import { lirePlanningRessource } from '../src/planning/planning-ressource.js';
import type { Acteur } from '../src/planning/projets.js';
import { lireTauxRessources } from '../src/planning/taux.js';
import { resetDb, testDbUrl } from './helpers.js';
import { LECTURE, remplirMesures } from './jeu-mesures.js';
import { remplirVolumetrie } from './jeu-volumetrie.js';
import {
  lireJoursAncien,
  SQL_CHARGE_ANCIENNE,
  SQL_LIGNES_ANCIENNES,
  type PaireAncienne,
} from './reference-mesures.js';

const DUREE = 120000;
const DEBUT = '2026-12';
const N = 13;
const PERIODE = { debut: DEBUT, filtre: { genre: 'toutes' as const }, n: N };

/** Base observée : texte, paramètres et nombre de lignes rendues de chaque requête. */
function observer(pool: pg.Pool) {
  const requetes: { texte: string; params: unknown[]; lignes: number }[] = [];
  const query = async (texte: string, params: unknown[] = []) => {
    const r = await pool.query(texte, params);
    requetes.push({ texte, params, lignes: r.rows.length });
    return r;
  };
  return { db: { query } as unknown as Db, requetes };
}

const parCle = <T extends { ressource_id: number; element_id: number; mois: string }>(
  l: T[],
): T[] =>
  [...l].sort(
    (x, y) =>
      x.element_id - y.element_id ||
      x.ressource_id - y.ressource_id ||
      x.mois.localeCompare(y.mois),
  );

describe('rapidite-2 : mesures, coûts et bilans', () => {
  let pool: pg.Pool;
  let admin: Acteur;
  let anciennes: PaireAncienne[];
  let nbJours: number;
  const mois = listerMois(DEBUT, N);

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool);
    admin = { id: (await remplirMesures(pool)).admin.id, role: 'administrateur' };
    anciennes = await lireJoursAncien(pool);
    nbJours = anciennes.reduce((s, p) => s + p.jours.length, 0);
  }, DUREE);
  afterAll(async () => {
    await pool.end();
  });

  const paire = (p: PaireAncienne) => ({
    ressource_id: p.ressource_id,
    projet_id: p.projet_id,
    element_id: p.element_id,
  });

  it('VOL-4 : mesures et mois identiques à l’ancien calcul jour par jour', async () => {
    const fines = await lireChargeFine(pool, admin, PERIODE);
    const { rows } = await pool.query(SQL_CHARGE_ANCIENNE, ['2026-12-01', '2028-01-01']);
    expect(rows.length).toBeGreaterThan(2000);
    expect(parCle(fines.lignes)).toEqual(parCle(rows));

    const r = await etendreChargeFine(pool, admin, fines, LECTURE, { moisJours: true });
    const attendues = anciennes.map((p) => {
      const m = mesurerPaire({ jours: p.jours, lecture: LECTURE, mois });
      return { p: paire(p), m };
    });
    expect(r.mesures).toEqual(attendues.map(({ p, m }) => ({ ...p, ...m.vie })));
    expect(r.mois_jours).toEqual(
      attendues.flatMap(({ p, m }) =>
        m.mois
          .filter((x) => x.realise !== 0 || x.reste !== 0)
          .map((x) => ({ ...p, mois: x.mois, realise: x.realise, reste: x.reste })),
      ),
    );
    // Le jeu couvre les cas : réalisé non validé partiel, et reste venu d'imputations postérieures à la lecture.
    expect(
      r.mesures.some((m) => m.realise_non_valide > 0 && m.realise_non_valide < m.realise),
    ).toBe(true);
  });

  it('VOL-5 : coûts identiques à l’ancien calcul jour par jour', async () => {
    const fines = await lireChargeFine(pool, admin, PERIODE);
    const r = await lireCoutsFins(pool, admin, fines, LECTURE);
    const taux = await lireTauxRessources(pool, [...new Set(anciennes.map((p) => p.ressource_id))]);
    const attendues = anciennes.map((p) => {
      const t = taux.get(p.ressource_id)!;
      return {
        p: paire(p),
        v: valoriserPaire({
          jours: p.jours,
          lecture: LECTURE,
          mois,
          taux: t.propres,
          taux_equipe: t.equipe,
        }),
      };
    });
    expect(r.mesures).toEqual(attendues.map(({ p, v }) => ({ ...p, ...v.vie })));
    const presents = new Set(
      fines.lignes.map((l) => `${l.ressource_id}:${l.element_id}:${l.mois}`),
    );
    expect(parCle(r.lignes)).toEqual(
      parCle(
        attendues.flatMap(({ p, v }) =>
          v.mois
            .filter((m) => presents.has(`${p.ressource_id}:${p.element_id}:${m.mois}`))
            .map((m) => ({ ...p, ...m })),
        ),
      ),
    );
    expect(r.mesures.some((m) => m.taux_manquant && m.realise > 0)).toBe(true);
    expect(r.mesures.some((m) => m.realise === 0 && !m.taux_manquant)).toBe(true);
  });

  it('VOL-6 : lignes d’un bilan identiques à l’ancien calcul', async () => {
    const r = await enregistrerArrete(pool, admin, 'Bilan VOL-6', LECTURE);
    expect('resume' in r).toBe(true);
    const { rows } = await pool.query(
      `SELECT ressource_id, projet_id, element_id, to_char(mois, 'YYYY-MM') AS mois, realise, realise_non_valide,
              reste, realise_cout, realise_non_valide_cout, reste_cout, cout, taux_manquant
         FROM arrete_ligne l JOIN arrete a ON a.id = l.arrete_id WHERE a.nom = 'Bilan VOL-6'`,
    );
    const taux = await lireTauxRessources(pool, [...new Set(anciennes.map((p) => p.ressource_id))]);
    const attendues = anciennes.flatMap((p) => {
      const t = taux.get(p.ressource_id)!;
      const js = mesurerPaire({ jours: p.jours, lecture: LECTURE, mois });
      const vs = valoriserPaire({
        jours: p.jours,
        lecture: LECTURE,
        mois,
        taux: t.propres,
        taux_equipe: t.equipe,
      });
      return mois.flatMap((m, i) => {
        const j = js.mois[i]!;
        const v = vs.mois[i]!;
        if (j.realise + j.reste === 0) return [];
        return [
          {
            ...paire(p),
            mois: m,
            realise: j.realise,
            realise_non_valide: j.realise_non_valide,
            reste: j.reste,
            realise_cout: v.realise,
            realise_non_valide_cout: v.realise_non_valide,
            reste_cout: v.reste,
            cout: v.cout,
            taux_manquant: v.taux_manquant,
          },
        ];
      });
    });
    expect(parCle(rows)).toEqual(parCle(attendues));
  });

  it('VOL-7-r1 : aucune requête ne rend une ligne par jour', async () => {
    const o = observer(pool);
    const fines = await lireChargeFine(o.db, admin, PERIODE);
    await etendreChargeFine(o.db, admin, fines, LECTURE, { moisJours: true });
    await lireCoutsFins(o.db, admin, fines, LECTURE);
    // Création d'un bilan : client de transaction observé par le pool.
    const maxBilan: number[] = [];
    const poolObserve = {
      connect: async () => {
        const c = await pool.connect();
        return new Proxy(c, {
          get(cible, cle) {
            const v = Reflect.get(cible, cle) as unknown;
            if (cle === 'query') {
              return async (...a: unknown[]) => {
                const r = await (cible.query as (...x: unknown[]) => Promise<pg.QueryResult>)(...a);
                maxBilan.push(r.rows.length);
                return r;
              };
            }
            return typeof v === 'function' ? (v.bind(cible) as unknown) : v;
          },
        });
      },
    } as unknown as pg.Pool;
    await enregistrerArrete(poolObserve, admin, 'Bilan VOL-7', LECTURE);
    expect(nbJours).toBeGreaterThan(25000);
    expect(Math.max(...o.requetes.map((r) => r.lignes))).toBeLessThan(nbJours / 2);
    expect(maxBilan.length).toBeGreaterThan(5);
    expect(Math.max(...maxBilan)).toBeLessThan(nbJours / 2);
  });

  it('VOL-10 : un taux propre et un taux d’équipe finissant le 9999-12-31 valent des périodes ouvertes', async () => {
    const lignesDe = async (nom: string) =>
      (
        await pool.query(
          `SELECT l.ressource_id, l.element_id, l.mois, l.realise_cout, l.reste_cout, l.cout, l.taux_manquant
             FROM arrete_ligne l JOIN arrete a ON a.id = l.arrete_id WHERE a.nom = $1 ORDER BY 1, 2, 3`,
          [nom],
        )
      ).rows;
    const fines = await lireChargeFine(pool, admin, PERIODE);
    const couts = await lireCoutsFins(pool, admin, fines, LECTURE);
    await enregistrerArrete(pool, admin, 'Bilan VOL-10 ouvert', LECTURE);
    const propres = await pool.query(
      `UPDATE taux_journalier SET fin = '9999-12-31' WHERE fin IS NULL`,
    );
    const equipes = await pool.query(`UPDATE taux_equipe SET fin = '9999-12-31' WHERE fin IS NULL`);
    expect([propres.rowCount! > 0, equipes.rowCount! > 0]).toEqual([true, true]);
    expect(await lireCoutsFins(pool, admin, fines, LECTURE)).toEqual(couts);
    await enregistrerArrete(pool, admin, 'Bilan VOL-10 borné', LECTURE);
    const attendues = await lignesDe('Bilan VOL-10 ouvert');
    expect(attendues.length).toBeGreaterThan(1000);
    expect(await lignesDe('Bilan VOL-10 borné')).toEqual(attendues);
  });
});

describe('rapidite-2 : Mes tâches et planning d’une ressource', () => {
  let pool: pg.Pool;
  let admin: Acteur;
  let ressources: number[];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool);
    const jeu = await remplirMesures(pool);
    admin = { id: jeu.admin.id, role: 'administrateur' };
    ressources = (
      await pool.query<{ id: number }>(
        `SELECT id FROM utilisateur WHERE role = 'ressource' ORDER BY id`,
      )
    ).rows.map((r) => r.id);
    // Une feuille, un sous-lot (parent direct) et un lot (deux niveaux) clos ; un projet racine à sous-projet, un projet
    // sans sous-projet et un sous-projet clos ; un modèle.
    const fermer = (nom: string, projet: number) =>
      pool.query(
        `UPDATE activite SET close = true
          WHERE id IN (SELECT id FROM element WHERE nom = $1 AND projet_id = $2)`,
        [nom, projet],
      );
    await fermer('Tâche 1.1.1', jeu.projets[4]!);
    await fermer('Sous-lot 2', jeu.projets[4]!);
    await fermer('Lot 3', jeu.projets[5]!);
    await pool.query('UPDATE projet SET clos = true WHERE id = ANY($1::int[])', [
      [jeu.projets[0], jeu.projets[7], jeu.projets[19]],
    ]);
    await pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [jeu.projets[8]]);
    await pool.query('ANALYZE');
  }, DUREE);
  afterAll(async () => {
    await pool.end();
  });

  const parAssignation = (l: { assignation_id: number }[]) =>
    [...l].sort((x, y) => x.assignation_id - y.assignation_id);

  it('VOL-8 : mêmes lignes que l’ancien calcul pour chaque ressource', async () => {
    let total = 0;
    for (const id of ressources) {
      const { rows: attendues } = await pool.query<{ assignation_id: number }>(
        SQL_LIGNES_ANCIENNES,
        [id],
      );
      const { rows } = await lireLignesRetenues(pool, id);
      expect(parAssignation(rows)).toEqual(parAssignation(attendues));
      const ids = parAssignation(attendues).map((r) => r.assignation_id);
      const taches = parAssignation(await lireMesTaches(pool, id));
      expect(taches.map((t) => t.assignation_id)).toEqual(ids);
      const planning = (await lirePlanningRessource(pool, admin, id))!;
      expect(parAssignation(planning.lignes).map((l) => l.assignation_id)).toEqual(ids);
      total += ids.length;
    }
    // 800 assignations : les exclusions jouent, sans tout retirer.
    expect(total).toBeGreaterThan(400);
    expect(total).toBeLessThan(700);
  });
});

describe('rapidite-2 : blocs lus pour les lignes ouvertes, volumétrie entière', () => {
  let pool: pg.Pool;
  let id: number;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool);
    id = (await remplirVolumetrie(pool)).ressource.id;
  }, DUREE);
  afterAll(async () => {
    await pool.end();
  });

  it('VOL-9 : la requête lit moins du tiers des blocs de l’ancienne', async () => {
    const blocs = async (texte: string, params: unknown[]): Promise<number> => {
      const { rows } = await pool.query<{ 'QUERY PLAN': { Plan: Record<string, number> }[] }>(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${texte}`,
        params,
      );
      const plan = rows[0]!['QUERY PLAN'][0]!.Plan;
      return plan['Shared Hit Blocks']! + plan['Shared Read Blocks']!;
    };
    const o = observer(pool);
    await lireLignesRetenues(o.db, id);
    const requete = o.requetes.find((r) => r.texte.includes('charge_assignee'))!;
    const nouveau = await blocs(requete.texte, requete.params);
    const ancien = await blocs(SQL_LIGNES_ANCIENNES, [id]);
    expect(nouveau).toBeLessThan(ancien / 3);
  });
});
