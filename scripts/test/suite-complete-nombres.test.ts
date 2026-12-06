import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { lancer, RACINE } from './outillage-helpers.js';

// Nombres de tests au journal des suites (D-391). Valeurs de D-391, rapports au format réel des outils.
const lib = () => import('../lib/journal-suites.mjs');
const dossiers: string[] = [];
const dossier = () => {
  const d = mkdtempSync(join(tmpdir(), 'sui-nb-'));
  dossiers.push(d);
  return d;
};
afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
});
const nouveauJournal = (contenu?: string) => {
  const chemin = join(dossier(), 'journal.jsonl');
  if (contenu !== undefined) writeFileSync(chemin, contenu);
  return chemin;
};
const ligne = (o: object) => `${JSON.stringify(o)}\n`;

// Extraits de rapports réels (vitest 5.1.0 `--reporter=json`, Playwright 1.65.1 `json`).
const rapportVitest = {
  numTotalTestSuites: 3,
  numPassedTestSuites: 3,
  numFailedTestSuites: 0,
  numPendingTestSuites: 0,
  numTotalTests: 12,
  numPassedTests: 8,
  numFailedTests: 1,
  numPendingTests: 2,
  numTodoTests: 1,
  startTime: 1796552487822,
  success: false,
  testResults: [],
};
const rapportPlaywright = {
  config: {},
  suites: [],
  errors: [],
  stats: {
    startTime: '2026-12-06T10:21:52.322Z',
    duration: 1993.5,
    expected: 10,
    skipped: 3,
    unexpected: 2,
    flaky: 1,
  },
};
const nombres = (reussis: number, echoues: number, ignores: number, total: number) => ({
  reussis,
  echoues,
  ignores,
  total,
});

describe('SUI-12 lecture des rapports structurés', () => {
  it('vitest : réussis, échoués, ignorés (pending + todo), total', async () => {
    const { nombresVitest } = await lib();
    expect(nombresVitest(rapportVitest)).toEqual(nombres(8, 1, 3, 12));
  });
  it('Playwright : réussis (expected + flaky), échoués (unexpected), ignorés (skipped), total', async () => {
    const { nombresPlaywright } = await lib();
    expect(nombresPlaywright(rapportPlaywright)).toEqual(nombres(11, 2, 3, 16));
  });
  it.each([
    ['rapport absent', undefined],
    ['rapport null', null],
    ['champ manquant', { ...rapportVitest, numFailedTests: undefined }],
    ['champ non entier', { ...rapportVitest, numPassedTests: '8' }],
    ['champ négatif', { ...rapportVitest, numPendingTests: -1, numTodoTests: 4 }],
    ['somme différente du total', { ...rapportVitest, numTotalTests: 13 }],
  ])('vitest, %s : null', async (_cas, rapport) => {
    const { nombresVitest } = await lib();
    expect(nombresVitest(rapport)).toBeNull();
  });
  it.each([
    ['rapport absent', undefined],
    ['stats absentes', { ...rapportPlaywright, stats: undefined }],
    ['champ manquant', { stats: { ...rapportPlaywright.stats, flaky: undefined } }],
    ['champ non entier', { stats: { ...rapportPlaywright.stats, expected: 1.5 } }],
  ])('Playwright, %s : null', async (_cas, rapport) => {
    const { nombresPlaywright } = await lib();
    expect(nombresPlaywright(rapport)).toBeNull();
  });
  it('lireRapport : fichier absent ou JSON invalide → null ; fichier valide → nombres', async () => {
    const { lireRapport, nombresVitest } = await lib();
    const d = dossier();
    expect(lireRapport(join(d, 'absent.json'), nombresVitest)).toBeNull();
    writeFileSync(join(d, 'invalide.json'), '{"numTotalTests":');
    expect(lireRapport(join(d, 'invalide.json'), nombresVitest)).toBeNull();
    writeFileSync(join(d, 'ok.json'), JSON.stringify(rapportVitest));
    expect(lireRapport(join(d, 'ok.json'), nombresVitest)).toEqual(nombres(8, 1, 3, 12));
  });
});

const runner = (
  v: { code: number; nombres?: unknown },
  e: { code: number; nombres?: unknown },
  appels: string[] = [],
) => ({
  vitest: async () => {
    appels.push('vitest');
    return v;
  },
  e2e: async () => {
    appels.push('e2e');
    return e;
  },
});
const executer = async (r: ReturnType<typeof runner>) => {
  const { executerSuite, lireJournal } = await lib();
  const chemin = nouveauJournal();
  const res = await executerSuite({
    chemin,
    lot: 'lot-n',
    commit: 'abc1234',
    arbrePropre: true,
    runner: r,
  });
  return { res, fin: lireJournal(chemin)[1]! };
};

describe('SUI-13 nombres écrits, vert seulement si échoués = 0 et total > 0', () => {
  it('vert et vert : les quatre nombres de chaque outil dans la ligne fin', async () => {
    const { res, fin } = await executer(
      runner(
        { code: 0, nombres: nombres(2140, 0, 4, 2144) },
        { code: 0, nombres: nombres(1019, 0, 1, 1020) },
      ),
    );
    expect(res).toEqual({ code: 0, resultat: 'vert' });
    expect(fin.vitest).toMatchObject({ statut: 'vert', ...nombres(2140, 0, 4, 2144) });
    expect(fin.e2e).toMatchObject({ statut: 'vert', ...nombres(1019, 0, 1, 1020) });
    expect(fin.resultat).toBe('vert');
  });
  it('vitest total 0 avec code 0 : rouge, e2e non lancés', async () => {
    const appels: string[] = [];
    const { res, fin } = await executer(
      runner(
        { code: 0, nombres: nombres(0, 0, 0, 0) },
        { code: 0, nombres: nombres(1, 0, 0, 1) },
        appels,
      ),
    );
    expect(res.code).not.toBe(0);
    expect(res.resultat).toBe('échec vitest');
    expect(appels).toEqual(['vitest']);
    expect(fin.vitest).toMatchObject({ statut: 'rouge', ...nombres(0, 0, 0, 0) });
    expect(fin.e2e).toMatchObject({ statut: 'non lancé' });
  });
  it('e2e échoués > 0 avec code 0 : rouge', async () => {
    const { res, fin } = await executer(
      runner({ code: 0, nombres: nombres(5, 0, 0, 5) }, { code: 0, nombres: nombres(9, 1, 0, 10) }),
    );
    expect(res.code).not.toBe(0);
    expect(res.resultat).toBe('échec e2e');
    expect(fin.e2e).toMatchObject({ statut: 'rouge', ...nombres(9, 1, 0, 10) });
  });
  it('e2e total 0 avec code 0 : rouge', async () => {
    const { res, fin } = await executer(
      runner({ code: 0, nombres: nombres(5, 0, 0, 5) }, { code: 0, nombres: nombres(0, 0, 0, 0) }),
    );
    expect(res.resultat).toBe('échec e2e');
    expect(fin.e2e).toMatchObject({ statut: 'rouge', total: 0 });
  });
});

describe("SUI-17 un outil dont tous les tests sont ignorés n'est pas vert", () => {
  it('vitest réussis 0, ignorés 3, code 0 : rouge, e2e non lancés', async () => {
    const appels: string[] = [];
    const { res, fin } = await executer(
      runner(
        { code: 0, nombres: nombres(0, 0, 3, 3) },
        { code: 0, nombres: nombres(1, 0, 0, 1) },
        appels,
      ),
    );
    expect(res.code).not.toBe(0);
    expect(res.resultat).toBe('échec vitest');
    expect(appels).toEqual(['vitest']);
    expect(fin.vitest).toMatchObject({ statut: 'rouge', ...nombres(0, 0, 3, 3) });
  });
  it('e2e réussis 0, ignorés 2, code 0 : rouge', async () => {
    const { res, fin } = await executer(
      runner({ code: 0, nombres: nombres(5, 0, 0, 5) }, { code: 0, nombres: nombres(0, 0, 2, 2) }),
    );
    expect(res.code).not.toBe(0);
    expect(res.resultat).toBe('échec e2e');
    expect(fin.e2e).toMatchObject({ statut: 'rouge', ...nombres(0, 0, 2, 2) });
  });
});

describe('SUI-14 nombres illisibles : erreur, jamais vert', () => {
  it.each([
    ['absents', undefined],
    ['null', null],
    ['incomplets', { reussis: 1, echoues: 0, ignores: 0 }],
  ])('vitest, nombres %s, code 0 : « erreur vitest », e2e non lancés', async (_cas, n) => {
    const appels: string[] = [];
    const { res, fin } = await executer(
      runner({ code: 0, nombres: n }, { code: 0, nombres: nombres(1, 0, 0, 1) }, appels),
    );
    expect(res).toEqual({ code: 1, resultat: 'erreur vitest' });
    expect(appels).toEqual(['vitest']);
    expect(fin.vitest?.statut).toBe('erreur');
    expect(fin.vitest?.total).toBeUndefined();
    expect(fin.e2e).toMatchObject({ statut: 'non lancé' });
    expect(fin.resultat).toBe('erreur vitest');
  });
  it('e2e, nombres absents, code 0 : « erreur e2e »', async () => {
    const { res, fin } = await executer(
      runner({ code: 0, nombres: nombres(3, 0, 0, 3) }, { code: 0 }),
    );
    expect(res).toEqual({ code: 1, resultat: 'erreur e2e' });
    expect(fin.vitest).toMatchObject({ statut: 'vert', total: 3 });
    expect(fin.e2e?.statut).toBe('erreur');
    expect(fin.resultat).toBe('erreur e2e');
  });
});

describe('SUI-15 affichage des nombres, « inconnu » pour les anciennes entrées', () => {
  const ancienne = {
    evenement: 'fin',
    date: '2026-12-06T05:47:28.927Z',
    commit: '1c7c2a7',
    lot: 'lot-l',
    vitest: { statut: 'vert', duree_s: 556.9 },
    e2e: { statut: 'vert', duree_s: 830.7 },
    resultat: 'vert',
  };
  const nouvelle = {
    ...ancienne,
    commit: 'def5678',
    vitest: { statut: 'vert', duree_s: 500, ...nombres(2140, 0, 4, 2144) },
    e2e: { statut: 'vert', duree_s: 800, ...nombres(1019, 0, 1, 1020) },
  };
  it('resumeNombres : nombres, « inconnu », « non lancé »', async () => {
    const { resumeNombres } = await lib();
    expect(resumeNombres(nouvelle)).toBe(
      'vitest : réussis 2140, échoués 0, ignorés 4, total 2144 ; e2e : réussis 1019, échoués 0, ignorés 1, total 1020',
    );
    expect(resumeNombres(ancienne)).toBe('vitest : inconnu ; e2e : inconnu');
    expect(resumeNombres({ ...nouvelle, e2e: { statut: 'non lancé', duree_s: 0 } })).toBe(
      'vitest : réussis 2140, échoués 0, ignorés 4, total 2144 ; e2e : non lancé',
    );
  });
  it('--lister : sous chaque ligne fin, ses nombres ; journal inchangé', async () => {
    const { afficherLot } = await lib();
    const debut = {
      evenement: 'debut',
      date: '2026-12-06T05:24:21.362Z',
      commit: '1c7c2a7',
      lot: 'lot-l',
    };
    const contenu =
      ligne(debut) + ligne(ancienne) + ligne({ ...debut, commit: 'def5678' }) + ligne(nouvelle);
    const chemin = nouveauJournal(contenu);
    expect(afficherLot(chemin, 'lot-l')).toBe(
      [
        JSON.stringify(debut),
        JSON.stringify(ancienne),
        '  nombres : vitest : inconnu ; e2e : inconnu',
        JSON.stringify({ ...debut, commit: 'def5678' }),
        JSON.stringify(nouvelle),
        '  nombres : vitest : réussis 2140, échoués 0, ignorés 4, total 2144 ; e2e : réussis 1019, échoués 0, ignorés 1, total 1020',
      ].join('\n'),
    );
    expect(afficherLot(chemin, 'absent')).toBe(
      'aucune suite complète au journal pour le lot « absent »',
    );
    expect(readFileSync(chemin, 'utf8')).toBe(contenu);
  });
  it('--lister sur le journal réel : la dernière suite de param-4 affiche « inconnu »', async () => {
    const r = await lancer('node', ['scripts/suite-complete.mjs', '--lister', 'param-4']);
    expect(r.code).toBe(0);
    expect(r.sortie).toContain('  nombres : vitest : inconnu ; e2e : inconnu');
  });
});

describe('SUI-16 câblage réel des rapports JSON', () => {
  it('commande vitest : rapport écrit et lu (suite-complete-lot.test.ts : total 7)', async () => {
    const { commandesSuite, lireRapport } = await lib();
    const c = commandesSuite(dossier()).vitest;
    const r = await lancer(c.commande, [...c.args, 'scripts/test/suite-complete-lot.test.ts'], {
      cwd: c.cwd,
      env: c.env,
    });
    expect(r.code).toBe(0);
    expect(lireRapport(c.rapport, c.lecteur)).toEqual(nombres(7, 0, 0, 7));
  }, 120_000);
  it('commande e2e : rapport écrit et lu (spec créée par le test, --list : total 1, ignorés 1)', async () => {
    const { commandesSuite, lireRapport } = await lib();
    const d = dossier();
    const playwright = pathToFileURL(join(RACINE, 'node_modules/@playwright/test/index.mjs')).href;
    writeFileSync(
      join(d, 'sui-16.spec.mjs'),
      `import { test } from '${playwright}';\ntest('SUI-16 fixture', () => {});\n`,
    );
    writeFileSync(
      join(d, 'playwright.config.mjs'),
      `export default { testDir: ${JSON.stringify(d)} };\n`,
    );
    const c = commandesSuite(dossier()).e2e;
    const r = await lancer(
      c.commande,
      [...c.args, '--list', '--config', join(d, 'playwright.config.mjs')],
      {
        cwd: c.cwd,
        env: c.env,
      },
    );
    expect(r.code).toBe(0);
    expect(lireRapport(c.rapport, c.lecteur)).toEqual(nombres(0, 0, 1, 1));
  }, 120_000);
  it('les commandes partent de la racine du dépôt', async () => {
    const { commandesSuite } = await lib();
    const c = commandesSuite(dossier());
    expect(c.vitest.cwd).toBe(RACINE);
    expect(c.e2e.cwd).toBe(RACINE);
  });
});
