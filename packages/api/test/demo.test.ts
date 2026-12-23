import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { exigerBaseDemo, urlBaseDemo } from '../src/demo/base.js';
import { motDePasseDemo, remplirDemo } from '../src/demo/remplir.js';
import { useTestApp } from './helpers.js';
import { type Acteur } from './lot1-helpers.js';
import { calculer, empreinte } from './lot2a-helpers.js';
import { planLu } from './lecture-service.js';

/** Jeu de démonstration (D-117) : lundi de la semaine du jour fixé, valeurs de la consigne. */
const LUNDI = '2027-01-04';

type Ligne = Record<string, unknown>;

async function connecter(ctx: ReturnType<typeof useTestApp>, login: string): Promise<Acteur> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifiant: login, mot_de_passe: motDePasseDemo(login) },
  });
  expect(res.statusCode, `connexion ${login}`).toBe(200);
  const c = res.cookies.find((x) => x.name === 'session')!;
  return { id: (res.json() as { id: number }).id, email: login, cookie: `${c.name}=${c.value}` };
}

async function demarrer(ctx: ReturnType<typeof useTestApp>, lundi = LUNDI): Promise<void> {
  // Compte d'amorce de D-071 (admin / admin), exception à la longueur minimale (D-274).
  await creerAdminDeDeveloppement(ctx.pool, { nodeEnv: 'development' }, { warn: () => undefined });
  await remplirDemo(ctx.app, { lundi });
}

/** Lundi de la semaine du jour réel (comme le CLI) : tous ses jours antérieurs sont passés. */
function lundiReel(): string {
  const d = new Date();
  const jour = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  jour.setUTCDate(jour.getUTCDate() - ((jour.getUTCDay() + 6) % 7));
  return jour.toISOString().slice(0, 10);
}
const decale = (jour: string, n: number): string => {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function lire(ctx: ReturnType<typeof useTestApp>, sql: string): Promise<Ligne[]> {
  return (await ctx.pool.query<Ligne>(sql)).rows;
}

describe('Jeu de démonstration (D-117)', () => {
  const ctx = useTestApp();
  afterEach(() => void vi.useRealTimers());

  // Jour du serveur au milieu d'une semaine imputée du jeu : la saisie de DEMO-S (jeudi, puis mercredi) est encore
  // à venir, chefb n'a rien à rejeter ni à valider ; le jeu se crée quand même.
  it.each([
    ['2026-12-23', '2026-12-21'],
    ['2026-12-29', '2026-12-28'],
  ])(
    'DEMO-7 : jeu créé le %s, feuille d’alice soumise sans décision de chefb',
    async (jour, semaine) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${jour}T10:00:00Z`) });
      await demarrer(ctx);
      expect(
        await lire(
          ctx,
          `SELECT f.statut, (SELECT count(*)::int FROM validation_feuille v WHERE v.feuille_id = f.id) AS validations
           FROM feuille_temps f JOIN utilisateur u ON u.id = f.ressource_id
          WHERE u.login = 'alice' AND f.lundi = '${semaine}'`,
        ),
      ).toEqual([{ statut: 'soumise', validations: 0 }]);
    },
  );

  // Révision DEMO-1-r3 (D-436, D-389) : compte `controle` (contrôleur de gestion) ajouté au jeu.
  it('DEMO-1-r3 : comptes, projets, hiérarchie, affectations, modèle, projet clos, drapeaux, connexion de chefb', async () => {
    await demarrer(ctx);

    const users = await lire(
      ctx,
      'SELECT login, role, est_ressource, initiales FROM utilisateur ORDER BY login',
    );
    expect(users.map((u) => [u.login, u.role, u.est_ressource])).toEqual([
      ['admin', 'administrateur', false],
      ['alice', 'ressource', true],
      ['bob', 'ressource', true],
      ['chefa', 'chef_de_projet', false],
      ['chefb', 'chef_de_projet', true],
      ['controle', 'controleur_gestion', false],
    ]);
    for (const u of users.filter((x) => x.login !== 'admin')) {
      expect(u.initiales, `initiales de ${String(u.login)}`).toMatch(/^.{1,4}$/);
    }

    const projets = await lire(
      ctx,
      `SELECT p.code, p.est_modele, p.clos, u.login AS chef, pp.code AS parent
         FROM projet p JOIN utilisateur u ON u.id = p.chef_id
         LEFT JOIN projet pp ON pp.id = p.parent_id ORDER BY p.code`,
    );
    expect(projets).toEqual([
      { code: 'DEMO-C', est_modele: false, clos: true, chef: 'chefa', parent: null },
      { code: 'DEMO-M', est_modele: true, clos: false, chef: 'admin', parent: null },
      { code: 'DEMO-Q', est_modele: false, clos: false, chef: 'chefa', parent: null },
      { code: 'DEMO-R', est_modele: false, clos: false, chef: 'chefa', parent: null },
      { code: 'DEMO-S', est_modele: false, clos: false, chef: 'chefb', parent: 'DEMO-R' },
    ]);

    const affectations = await lire(
      ctx,
      `SELECT p.code, u.login FROM affectation_projet a
         JOIN projet p ON p.id = a.projet_id JOIN utilisateur u ON u.id = a.ressource_id`,
    );
    const a = (code: string, login: string) =>
      affectations.some((x) => x.code === code && x.login === login);
    expect(a('DEMO-R', 'chefb')).toBe(true);
    expect(a('DEMO-S', 'alice')).toBe(true);

    // R : une phase parente à deux sous-activités, tous les modes, un jalon, FD, DD, FF, une close.
    const rows = await lire(
      ctx,
      `SELECT e.parent_id, a.mode, a.close, a.drapeaux, a.id
         FROM activite a JOIN element e ON e.id = a.id JOIN projet p ON p.id = e.projet_id
        WHERE p.code = 'DEMO-R'`,
    );
    const parents = new Set<unknown>(rows.map((r) => r.parent_id).filter((x) => x !== null));
    expect(parents.size).toBeGreaterThanOrEqual(1);
    const enfantsDeParent = rows.filter((r) => parents.has(r.parent_id));
    expect(enfantsDeParent.length).toBeGreaterThanOrEqual(2);
    const modes = new Set(rows.map((r) => r.mode));
    for (const m of ['ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'REGUL', 'MAN']) {
      expect(modes.has(m), `mode ${m}`).toBe(true);
    }
    expect(rows.some((r) => r.close === true)).toBe(true);
    const jalons = await lire(
      ctx,
      `SELECT 1 FROM jalon j JOIN element e ON e.id = j.id JOIN projet p ON p.id = e.projet_id
        WHERE p.code = 'DEMO-R'`,
    );
    expect(jalons.length).toBeGreaterThanOrEqual(1);
    const types = await lire(
      ctx,
      `SELECT DISTINCT d.type FROM dependance d JOIN element e ON e.id = d.successeur_id
         JOIN projet p ON p.id = e.projet_id WHERE p.code = 'DEMO-R'`,
    );
    expect(types.map((t) => t.type).sort()).toEqual(['DD', 'FD', 'FF']);

    // Révision D-031 (D-123 (8)) : aucune saisie MAN un jour de week-end ; la surcharge MAN vient de
    // deux activités MAN d'Alice qui ont une saisie le même jour ouvré.
    const weekEnds = await lire(
      ctx,
      `SELECT 1 FROM saisie_manuelle WHERE extract(dow FROM jour) IN (0, 6)`,
    );
    expect(weekEnds).toEqual([]);
    const communs = await lire(
      ctx,
      `SELECT s.jour FROM saisie_manuelle s
         JOIN assignation a ON a.id = s.assignation_id
         JOIN utilisateur u ON u.id = a.ressource_id
        WHERE u.login = 'alice'
        GROUP BY s.jour
       HAVING count(DISTINCT a.activite_id) >= 2`,
    );
    expect(communs.length).toBeGreaterThanOrEqual(1);
    // D-124 : au moins une de ces activités MAN d'Alice porte le drapeau `surcharge`.
    const enSurcharge = await lire(
      ctx,
      `SELECT DISTINCT act.id FROM activite act
         JOIN assignation a ON a.activite_id = act.id
         JOIN utilisateur u ON u.id = a.ressource_id
         JOIN saisie_manuelle s ON s.assignation_id = a.id
        WHERE u.login = 'alice' AND act.mode = 'MAN' AND 'surcharge' = ANY(act.drapeaux)
          AND s.jour IN (
            SELECT s2.jour FROM saisie_manuelle s2
              JOIN assignation a2 ON a2.id = s2.assignation_id
              JOIN utilisateur u2 ON u2.id = a2.ressource_id
             WHERE u2.login = 'alice'
             GROUP BY s2.jour HAVING count(DISTINCT a2.activite_id) >= 2)`,
    );
    expect(enSurcharge.length).toBeGreaterThanOrEqual(1);

    // Drapeaux produits par le moteur.
    const tous = new Set(rows.flatMap((r) => r.drapeaux as string[]));
    for (const d of ['retard', 'debut_non_respecte', 'surcharge', 'dependance_non_respectee']) {
      expect(tous.has(d), `drapeau ${d}`).toBe(true);
    }

    await connecter(ctx, 'chefb');
  });

  it('DEMO-2-r2 : chefb lance le calcul global (200), puis encore (200, même travail) (D-318 : calcul global, sans condition d’écriture)', async () => {
    await demarrer(ctx);
    const chefb = await connecter(ctx, 'chefb');

    const surS = await calculer(ctx, chefb, { d0: LUNDI });
    expect(surS.statusCode, surS.body).toBe(200);

    // Révision D-318 (règle (b)) : chefb, sans écriture sur R, lance le calcul global : 200 ; mêmes
    // entrées, mêmes sorties (SPEC §5.1) : travail planifié inchangé.
    const avant = (await empreinte(ctx)).travail_planifie;
    const surR = await calculer(ctx, chefb, { d0: LUNDI });
    expect(surR.statusCode, surR.body).toBe(200);
    expect((await empreinte(ctx)).travail_planifie).toEqual(avant);
  });

  it('DEMO-3 : nom de la base de démonstration, calculé par une fonction pure ; refus hors _demo', () => {
    expect(urlBaseDemo('postgres://u:p@h:5432/planersource')).toBe(
      'postgres://u:p@h:5432/planersource_demo',
    );
    expect(urlBaseDemo('postgres://u:p@h:5432/planersource?sslmode=disable')).toBe(
      'postgres://u:p@h:5432/planersource_demo?sslmode=disable',
    );
    expect(() => exigerBaseDemo('postgres://u:p@h:5432/planersource_demo')).not.toThrow();
    for (const nom of ['planersource', 'planersource_test', 'demo_x']) {
      expect(() => exigerBaseDemo(`postgres://u:p@h:5432/${nom}`), nom).toThrow();
    }
  });
  it('DEMO-5-r2 : charge vendue sur deux feuilles de DEMO-R (marge positive, marge négative), date client antérieure à la date planifiée d’un jalon de DEMO-R (D-149 (9)) ; les autres projets portent aussi une charge vendue (D-408)', async () => {
    await demarrer(ctx);
    const admin = await connecter(ctx, 'admin');
    const lireGantt = async (code: string) => {
      const { rows } = await ctx.pool.query<{ id: number }>(
        'SELECT id FROM projet WHERE code = $1',
        [code],
      );
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/projets/${rows[0]!.id}/gantt`,
        headers: { cookie: admin.cookie },
      });
      expect(res.statusCode, res.body).toBe(200);
      return res.json() as { elements: Record<string, unknown>[]; projet: { totaux: unknown } };
    };

    const r = await lireGantt('DEMO-R');
    const vendues = r.elements.filter(
      (e) => e.type === 'activite' && e.est_parent === false && e.charge_vendue != null,
    );
    expect(vendues).toHaveLength(2);
    expect(vendues.every((e) => e.est_parent === false)).toBe(true);
    const marges = vendues.map((e) => e.marge as number).sort((a, b) => a - b);
    expect(marges[0]).toBeLessThan(0);
    expect(marges[1]).toBeGreaterThan(0);

    const jalons = r.elements.filter((e) => e.type === 'jalon' && e.date_client != null);
    expect(jalons).toHaveLength(1);
    const jalon = jalons[0]!;
    expect(jalon.date_planifiee).not.toBeNull();
    expect(String(jalon.date_client) < String(jalon.date_planifiee)).toBe(true);
    expect(jalon.ecart_client as number).toBeGreaterThan(0);
    expect(jalon.engagement_depasse).toBe(true);

    for (const code of ['DEMO-S']) {
      const autre = await lireGantt(code);
      expect(
        autre.elements.filter((e) => e.date_client != null),
        code,
      ).toEqual([]);
    }
    // D-408 : les autres projets ordinaires portent une charge vendue (DTX-2) ; la date client reste sur DEMO-R seul.
    const { rows: ailleurs } = await ctx.pool.query(
      `SELECT 1 FROM jalon j JOIN element e ON e.id = j.id JOIN projet p ON p.id = e.projet_id
        WHERE j.date_client IS NOT NULL AND p.code <> 'DEMO-R'`,
    );
    expect(ailleurs).toEqual([]);
  });

  it('DEMO-4-r2 : feuilles de temps du jeu (statuts, commentaire, validations, imputations passées, charge réelle)', async () => {
    const lundi = lundiReel();
    const l14 = decale(lundi, -14);
    const l7 = decale(lundi, -7);
    await demarrer(ctx, lundi);

    const feuilles = await lire(
      ctx,
      `SELECT u.login, f.lundi::text AS lundi, f.statut, f.commentaire,
              (SELECT array_agg(p.code || ':' || v.login ORDER BY p.code)
                 FROM (SELECT vf.projet_id, uv.login FROM validation_feuille vf
                         JOIN utilisateur uv ON uv.id = vf.validateur_id
                        WHERE vf.feuille_id = f.id) v
                 JOIN projet p ON p.id = v.projet_id) AS validations
         FROM feuille_temps f JOIN utilisateur u ON u.id = f.ressource_id
        ORDER BY f.lundi, u.login`,
    );
    expect(feuilles.map((f) => [f.login, f.lundi, f.statut, f.commentaire, f.validations])).toEqual(
      [
        ['alice', l14, 'rejetee', 'Imputations du jeudi à revoir', null],
        ['bob', l14, 'validee', null, ['DEMO-R:chefa']],
        ['alice', l7, 'soumise', null, ['DEMO-S:chefb']],
        ['bob', l7, 'soumise', null, null],
        ['alice', lundi, 'brouillon', null, null],
      ],
    );

    type Vue = {
      feuilles: {
        ressource_nom: string;
        statut: string;
        projets: { projet_code: string; valide: boolean; peut_valider: boolean }[];
      }[];
    };
    const projetsAlice = async (login: string) => {
      const acteur = await connecter(ctx, login);
      const res = await ctx.app.inject({
        method: 'GET',
        url: `/api/validations?semaine=${l7}`,
        headers: { cookie: acteur.cookie },
      });
      expect(res.statusCode).toBe(200);
      const alice = (res.json() as Vue).feuilles.find((f) => f.ressource_nom === 'Alice')!;
      expect(alice.statut).toBe('soumise');
      return alice.projets;
    };
    const enChefa = await projetsAlice('chefa');
    const r = enChefa.find((p) => p.projet_code === 'DEMO-R')!;
    const s = enChefa.find((p) => p.projet_code === 'DEMO-S')!;
    expect([r.peut_valider, r.valide]).toEqual([true, false]);
    expect(s.valide).toBe(true);
    const enChefb = await projetsAlice('chefb');
    expect(enChefb.find((p) => p.projet_code === 'DEMO-S')!.valide).toBe(true);

    const imputations = await lire(
      ctx,
      `SELECT jour::text AS jour, EXTRACT(ISODOW FROM jour)::int AS isodow FROM imputation`,
    );
    expect(imputations.length).toBeGreaterThan(0);
    const aujourdhui = new Date().toISOString().slice(0, 10);
    for (const i of imputations) {
      expect(i.isodow as number, `jour ${String(i.jour)}`).toBeLessThanOrEqual(5);
      expect(String(i.jour) <= aujourdhui, `jour ${String(i.jour)} futur`).toBe(true);
    }
    const sansReel = await lire(
      ctx,
      `SELECT s.id FROM assignation s
        WHERE EXISTS (SELECT 1 FROM imputation i WHERE i.assignation_id = s.id)
          AND s.charge_reelle <= 0`,
    );
    expect(sansReel).toEqual([]);
  });

  it('DEMO-6-r1 : équipes « Développement » (alice, bob) et « Pilotage » (chefa, chefb), administrateur sans équipe, imputation passée d’alice, réel d’alice visible dans le plan de charge (D-154 (10))', async () => {
    const lundi = lundiReel();
    await demarrer(ctx, lundi);
    const membres = await lire(
      ctx,
      `SELECT e.nom AS equipe, u.login FROM utilisateur u JOIN equipe e ON e.id = u.equipe_id
        ORDER BY e.nom, u.login`,
    );
    expect(membres).toEqual([
      { equipe: 'Développement', login: 'alice' },
      { equipe: 'Développement', login: 'bob' },
      { equipe: 'Pilotage', login: 'chefa' },
      { equipe: 'Pilotage', login: 'chefb' },
    ]);
    const passees = await lire(
      ctx,
      `SELECT i.jour FROM imputation i
         JOIN assignation s ON s.id = i.assignation_id
         JOIN utilisateur u ON u.id = s.ressource_id
        WHERE u.login = 'alice' AND i.jour < CURRENT_DATE`,
    );
    expect(passees.length).toBeGreaterThan(0);

    const admin = await connecter(ctx, 'admin');
    const debut = decale(lundi, -14).slice(0, 7);
    // Lecture par `GET /api/charge` (D-361).
    const plan = await planLu(ctx, admin, `?debut=${debut}`);
    const alice = plan.ressources.find((r) => r.nom === 'Alice');
    expect(alice, 'Alice absente du plan de charge').toBeDefined();
    expect(alice!.mois.reduce((somme, m) => somme + m.reel, 0)).toBeGreaterThan(0);
  });
});
