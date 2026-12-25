// Lot bornes (D-520) : SPEC §8 « Bornes de saisie et de charge », BGF-1 à BGF-9 (docs/tests.md).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  clesProfondes,
  creerMondeDroits,
  JOUR,
  leaderDe,
  refusSansEffet,
  requete,
  S1,
} from './droits-helpers.js';
import { releve, testConfig, testDbUrl, useTestApp, type Role } from './helpers.js';
import { appel, creerActeur, creerProjet, type Acteur, type Corps } from './lot1-helpers.js';
import { creerActivite, creerJalon } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';

const HORS_BORNES = ['1999-12-31', '2100-01-01'];
const LIMITES = ['2000-01-01', '2099-12-31'];
const ROUTES = join(import.meta.dirname, '../src/routes');

/** Copie sans les clés dont la valeur est une liste vide. */
function sansListesVides(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sansListesVides);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(
    Object.entries(v)
      .filter(([, x]) => !(Array.isArray(x) && x.length === 0))
      .map(([k, x]) => [k, sansListesVides(x)]),
  );
}

describe('bornes de saisie et de charge (D-520)', () => {
  const ctx = useTestApp(() => JOUR);

  type Cas = [string, 'POST' | 'PATCH', string, (valeur: string) => Corps];

  async function modele(admin: Acteur): Promise<number> {
    const r = await appel(ctx, admin).post('/api/modeles', {
      code: 'MOD',
      nom: 'Modèle',
      date_debut: '2027-01-04',
    });
    expect(r.statusCode, r.body).toBe(201);
    return (r.json() as { id: number }).id;
  }

  /** Chaque cas : `refusees` en 400 sans écriture, `acceptees` en 200 ou 201. */
  async function verifier(qui: Acteur, cas: Cas[], refusees: string[], acceptees: string[]) {
    for (const [libelle, methode, url, corps] of cas) {
      for (const v of refusees) {
        await refusSansEffet(
          ctx,
          400,
          () => requete(ctx, qui, methode, url, corps(v)),
          undefined,
          `${libelle} ${v.slice(0, 10)}`,
        );
      }
      for (const v of acceptees) {
        const res = await requete(ctx, qui, methode, url, corps(v));
        expect(res.statusCode, `${libelle} ${v.slice(0, 10)} ${res.body}`).toBeLessThan(300);
      }
    }
  }

  it('BGF-1 : début d’un projet hors 2000 à 2099 → 400, base inchangée ; bornes incluses', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const m = await modele(admin);
    const p = await creerProjet(ctx, admin, { code: 'P', nom: 'Projet' });
    let n = 0;
    const nouveau = (date_debut: string) => ({ code: `N${(n += 1)}`, nom: 'Nouveau', date_debut });
    await verifier(
      admin,
      [
        ['projet', 'POST', '/api/projets', nouveau],
        ['modèle', 'POST', '/api/modeles', nouveau],
        ['copie', 'POST', `/api/projets/${m}/copie`, nouveau],
        ['modification', 'PATCH', `/api/projets/${p.id}`, (date_debut) => ({ date_debut })],
      ],
      HORS_BORNES,
      LIMITES,
    );
  });

  it('BGF-2 : dates validées et date client hors bornes → 400, base inchangée ; 2000-01-01 acceptée', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const p = await creerProjet(ctx, admin, { code: 'P', nom: 'Projet' });
    const a = await creerActivite(ctx, admin, p.id, { nom: 'A' });
    const jalon = await creerJalon(ctx, admin, p.id, { nom: 'J' });
    const activite = `/api/activites/${a.id}`;
    await verifier(
      admin,
      [
        ['début', 'PATCH', activite, (d) => ({ debut_valide: d, fin_valide: null })],
        ['fin', 'PATCH', activite, (d) => ({ debut_valide: null, fin_valide: d })],
        ['jalon', 'PATCH', `/api/jalons/${jalon.id}`, (d) => ({ date_validee: d })],
        ['client', 'PATCH', `/api/jalons/${jalon.id}`, (d) => ({ date_client: d })],
        [
          'création',
          'POST',
          `/api/projets/${p.id}/activites`,
          (d) => ({ nom: 'B', debut_valide: d }),
        ],
      ],
      HORS_BORNES,
      ['2000-01-01'],
    );
  });

  it('BGF-3 : d0 d’un calcul hors bornes → 400, base inchangée', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    await verifier(admin, [['calcul', 'POST', '/api/calcul', (d0) => ({ d0 })]], HORS_BORNES, [
      '2000-01-01',
    ]);
  });

  it('BGF-4 : nom de plus de 200 caractères → 400 sur les six entités, base inchangée ; 200 acceptés', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const p = await creerProjet(ctx, admin, { code: 'P', nom: 'Projet' });
    const a = await creerActivite(ctx, admin, p.id, { nom: 'A' });
    const jalon = await creerJalon(ctx, admin, p.id, { nom: 'J' });
    const jeu = { date_debut: '2027-01-04' };
    await verifier(
      admin,
      [
        ['projet', 'POST', '/api/projets', (nom) => ({ ...jeu, code: 'P2', nom })],
        ['projet', 'PATCH', `/api/projets/${p.id}`, (nom) => ({ nom })],
        ['modèle', 'POST', '/api/modeles', (nom) => ({ ...jeu, code: 'M2', nom })],
        ['activité', 'POST', `/api/projets/${p.id}/activites`, (nom) => ({ nom })],
        ['activité', 'PATCH', `/api/activites/${a.id}`, (nom) => ({ nom })],
        ['jalon', 'POST', `/api/projets/${p.id}/jalons`, (nom) => ({ nom })],
        ['jalon', 'PATCH', `/api/jalons/${jalon.id}`, (nom) => ({ nom })],
        [
          'calendrier',
          'POST',
          '/api/calendriers',
          (nom) => ({ nom, jours_travailles: [1, 2, 3, 4, 5] }),
        ],
        [
          'utilisateur',
          'POST',
          '/api/utilisateurs',
          (nom) => ({ nom, login: 'long', mot_de_passe: 'x', role: 'ressource' }),
        ],
        ['utilisateur', 'PATCH', `/api/utilisateurs/${admin.id}`, (nom) => ({ nom })],
      ],
      ['é'.repeat(201)],
      ['é'.repeat(200)],
    );
  });

  it('BGF-5 : quatrième demande de calcul simultanée → 409 sans attendre', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const client = await ctx.pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(hashtext('calcul'))");
      const calculer = () => appel(ctx, admin).post('/api/calcul', {});
      const premieres = [calculer(), calculer(), calculer()];
      // les trois premières attendent le verrou (une session de base chacune)
      await new Promise((r) => setTimeout(r, 500));
      const debut = Date.now();
      const res = await calculer();
      expect(Date.now() - debut).toBeLessThan(2000);
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toEqual({ erreur: 'Un calcul est déjà en cours' });
      await client.query("SELECT pg_advisory_unlock(hashtext('calcul'))");
      expect((await Promise.all(premieres)).map((r) => r.statusCode)).toEqual([200, 200, 200]);
      // les places sont rendues
      expect((await calculer()).statusCode).toBe(200);
    } finally {
      await client.query('SELECT pg_advisory_unlock_all()');
      client.release();
    }
  });

  it('BGF-6 : pilotage sur mesure, huit lectures ensemble → 200, trois connexions de lecture au plus', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const pool = new pg.Pool({ connectionString: testDbUrl(), max: 20 });
    let ouvertes = 0;
    let maximum = 0;
    // une lecture tient sa connexion par `connect` ; les autres requêtes passent par `query`
    const connecter = pool.connect.bind(pool) as () => Promise<pg.PoolClient>;
    const espion = Object.assign(Object.create(pool) as pg.Pool, {
      connect: async () => {
        const c = await connecter();
        ouvertes += 1;
        maximum = Math.max(maximum, ouvertes);
        const rendre = c.release.bind(c);
        c.release = (e?: Error | boolean) => {
          ouvertes -= 1;
          c.release = rendre;
          rendre(e);
        };
        return c;
      },
      query: pool.query.bind(pool),
    });
    const app = buildApp({ pool: espion, config: testConfig(), aujourdhui: () => JOUR });
    await app.ready();
    try {
      const url = '/api/pilotage/sur-mesure?lignes=projet&valeur=impute';
      const lire = (u: string) =>
        app.inject({ method: 'GET', url: u, headers: { cookie: admin.cookie } });
      const temoin = await lire(url);
      const reponses = await Promise.all(Array.from({ length: 8 }, () => lire(url)));
      expect(reponses.map((r) => r.statusCode)).toEqual(Array(8).fill(temoin.statusCode));
      expect(temoin.statusCode, temoin.body).toBe(200);
      expect(maximum).toBeLessThanOrEqual(3);
      expect(ouvertes).toBe(0);
    } finally {
      await app.close();
      await pool.end();
    }
  });

  it('BGF-7 : case « Peut enregistrer des arrêtés » historisée ; même valeur, aucune entrée', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const k = await creerActeur(ctx, 'k@example.test', 'controleur_gestion' as unknown as Role);
    const url = `/api/utilisateurs/${k.id}/reglage-controleur`;
    const lignes = async () =>
      (
        await ctx.pool.query(
          `SELECT utilisateur_id, operation, champ, ancienne_valeur, nouvelle_valeur FROM historique
            WHERE entite = 'utilisateur' AND entite_id = $1 ORDER BY id`,
          [k.id],
        )
      ).rows;
    const poser = (v: boolean) => requete(ctx, admin, 'PUT', url, { peut_enregistrer_arretes: v });
    expect((await poser(true)).statusCode).toBe(200);
    const attendue = {
      utilisateur_id: admin.id,
      operation: 'modification',
      champ: 'peut_enregistrer_arretes',
      ancienne_valeur: false,
      nouvelle_valeur: true,
    };
    expect(await lignes()).toEqual([attendue]);
    const avant = await releve(ctx, 'historique');
    expect((await poser(true)).statusCode).toBe(200);
    expect(await releve(ctx, 'historique')).toEqual(avant);
  });

  it('BGF-9 : délai d’une dépendance hors de -3650 à 3650 : 400, base inchangée ; 3650 accepté', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const p = await creerProjet(ctx, admin);
    const a = await creerActivite(ctx, admin, p.id);
    const b = await creerActivite(ctx, admin, p.id);
    const adresse = `/api/projets/${p.id}/dependances`;
    const corpsD = (delai: number) => ({ predecesseur_id: a.id, successeur_id: b.id, delai });
    const qui = appel(ctx, admin);
    for (const delai of [3651, -3651, 2147483647]) {
      const avant = await empreinte(ctx);
      expect((await qui.post(adresse, corpsD(delai))).statusCode, `${delai}`).toBe(400);
      expect(await empreinte(ctx)).toEqual(avant);
    }
    const d = await qui.post(adresse, corpsD(3650));
    expect(d.statusCode, d.body).toBe(201);
    const { id } = d.json() as { id: number };
    const avant = await empreinte(ctx);
    expect((await qui.patch(`/api/dependances/${id}`, { delai: 3651 })).statusCode).toBe(400);
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('BGF-8-r3 : balayage des routes GET, aucun montant pour le leader, un chef sans projet et une ressource', async () => {
    const m = await creerMondeDroits(ctx);
    const chefSeul = await creerActeur(ctx, 'seul@example.test', 'chef_de_projet');
    expect((await appel(ctx, m.admin).post('/api/calcul', {})).statusCode).toBe(200);
    const arrete = await appel(ctx, m.admin).post('/api/arretes', {
      nom: 'Bilan',
      date_arrete: JOUR,
    });
    expect(arrete.statusCode, arrete.body).toBe(201);
    const reference = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/references`, {
      nom: 'V1',
    });
    expect(reference.statusCode, reference.body).toBe(201);
    const id = (r: { json: () => unknown }) => (r.json() as { id: number }).id;

    // toute route GET déclarée dans src/routes : une route nouvelle entre d'elle-même dans le balayage
    const chemins = readdirSync(ROUTES)
      .filter((f) => f.endsWith('.ts'))
      .flatMap((f) =>
        [
          ...readFileSync(join(ROUTES, f), 'utf8').matchAll(
            /\.get(?:<[^(]*>)?\(\s*'(\/api[^']+)'/g,
          ),
        ].map((x) => x[1]!),
      );
    expect(chemins.length).toBeGreaterThanOrEqual(50);
    const parametres: Record<string, string> = {
      '/api/absences': `du=2027-01-01&au=2027-01-31`,
      '/api/absences/grille': 'mois=2027-01',
      '/api/activites/:id/jours-non-ouvres': 'mois=2027-01',
      '/api/activites/:id/saisies': 'mois=2027-01',
      '/api/charge': 'debut=2027-01&mesures=oui',
      '/api/charge/couts': 'debut=2027-01',
      '/api/pilotage/export': 'debut=2027-01&affichage=charge&regroupement=ressource',
      '/api/ecarts': `projet=${m.p.id}&reference=${id(reference)}`,
      '/api/ecarts/export': `projet=${m.p.id}&reference=${id(reference)}`,
      '/api/feuilles': `semaine=${S1}`,
      '/api/validations': `semaine=${S1}`,
      '/api/imputations/export': 'du=2027-01-01&au=2027-01-31',
      '/api/pilotage/sur-mesure': 'lignes=projet&valeur=impute',
      '/api/pilotage/sur-mesure/export': 'lignes=projet&valeur=impute',
      '/api/taux/du-jour': `date=${JOUR}`,
      '/api/arretes/:id': 'debut=2027-01',
    };
    const identifiants: [RegExp, number][] = [
      [/^\/api\/projets\//, m.p.id],
      [/^\/api\/activites\//, m.fp.id],
      [/^\/api\/arretes\//, id(arrete)],
      [/^\/api\/equipes\//, m.equipe.id],
      [/^\/api\/(ressources|utilisateurs)\//, m.alice.id],
      [/^\/api\/calendriers\//, 1],
    ];
    const adresse = (chemin: string) => {
      const n = identifiants.find(([r]) => r.test(chemin))?.[1];
      const q = parametres[chemin];
      return chemin.replace(':variante', 'clair').replace(':id', String(n)) + (q ? `?${q}` : '');
    };
    const CLES =
      /^(cout|cout_.*|.*_cout|taux_manquant|charge_vendue|marge|montant|taux_du_jour|vendu)$/;
    const COLONNES = /Coût|Vendu|Marge|€/;

    const lues = new Map<string, number>();
    const fautes: string[] = [];
    const non200: string[] = [];
    for (const [nom, qui] of [
      ['administrateur', m.admin],
      ['leader', leaderDe(m)],
      ['chef sans projet', chefSeul],
      ['ressource', m.zoe],
    ] as const) {
      for (const chemin of chemins) {
        const res = await requete(ctx, qui, 'GET', adresse(chemin));
        if (nom === 'administrateur' && res.statusCode !== 200)
          non200.push(`${chemin} ${res.statusCode}`);
        if (res.statusCode !== 200) continue;
        lues.set(nom, (lues.get(nom) ?? 0) + 1);
        if (nom === 'administrateur') continue;
        const type = String(res.headers['content-type']);
        if (type.includes('json')) {
          // une clé à liste vide (`taux_du_jour` d'un chef sans projet, §12.7 point 5) ne dit rien
          const cles = [...clesProfondes(sansListesVides(res.json()))].filter((c) => CLES.test(c));
          if (cles.length > 0) fautes.push(`${nom} ${chemin} : ${cles.join(', ')}`);
        } else if (type.includes('csv') && COLONNES.test(res.body)) {
          fautes.push(`${nom} ${chemin} : colonne de montant`);
        }
      }
    }
    expect(fautes).toEqual([]);
    // le balayage n'est pas vide : l'administrateur lit toutes les routes, sauf trois sans objet ici
    expect(non200.sort()).toEqual([
      '/api/parametres/logo/:variante 404', // aucun logo
      '/api/utilisateurs/:id/reglage-controleur 422', // Alice n'est pas contrôleur de gestion
      '/api/v1/planning 401', // jeton d'instance seulement, aucune session
    ]);
    expect(lues.get('leader')).toBeGreaterThanOrEqual(25);
    expect(lues.get('chef sans projet')).toBeGreaterThanOrEqual(25);
    expect(lues.get('ressource')).toBeGreaterThanOrEqual(8);
  });
});
