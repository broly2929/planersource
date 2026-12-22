import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lancer, RACINE } from './outillage-helpers.js';

// Pose automatique des tags (SPEC §13 point 7, D-454). Dépôt distant : un dépôt git nu local.
const ARCHIVE = 'broly2929/planersource-archive';
const PUBLIC = 'broly2929/planersource';
const script = join(RACINE, 'scripts/poser-tags.mjs');

let dossier: string;
let local: string;
let distant: string;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], {
    cwd,
    encoding: 'utf8',
  }).trim();

function commit(message: string): string {
  git(local, 'commit', '-q', '--allow-empty', '-m', message);
  return git(local, 'rev-parse', 'HEAD');
}

/** Tags du dépôt distant : nom → commit désigné (tag annoté résolu). */
function tagsDistants(): Record<string, string> {
  const noms = git(distant, 'tag').split('\n').filter(Boolean);
  return Object.fromEntries(
    noms.map((n) => [n, git(distant, 'rev-parse', `refs/tags/${n}^{commit}`)]),
  );
}

function lister(...lignes: string[]): void {
  mkdirSync(join(local, 'docs'), { recursive: true });
  writeFileSync(join(local, 'docs/tags.txt'), lignes.join('\n') + '\n');
}

/** Révision -r1 (D-461) : `origin` porte l'adresse GitHub du dépôt, redirigée vers le dépôt nu local. */
function origine(adresse: string): void {
  git(local, 'config', 'remote.origin.url', adresse);
  git(local, 'config', '--replace-all', `url.${distant}.insteadOf`, adresse);
}

const poser = (mode: string, depot: string) =>
  lancer('node', [script, mode], { cwd: local, env: { GITHUB_REPOSITORY: depot } });

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), 'tags-'));
  local = join(dossier, 'local');
  distant = join(dossier, 'distant.git');
  git(dossier, 'init', '-q', '--bare', distant);
  git(dossier, 'init', '-q', '-b', 'travail', local);
  git(local, 'remote', 'add', 'origin', distant);
  origine(`https://github.com/${ARCHIVE}`);
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

describe('Tags de lot, dépôt d’archive', () => {
  it('TAG-1-r1 : les tags absents sont posés sur leur commit, commentaires et lignes vides ignorés', async () => {
    origine(`https://github.com/${ARCHIVE}.git`);
    const a = commit('a');
    const b = commit('b');
    commit('c');
    lister('# tags des lots', '', `tests-lot ${a}`, `tests-lot-r1 ${b}`);
    const r = await poser('archive', ARCHIVE);
    expect(r.code, r.sortie).toBe(0);
    expect(tagsDistants()).toEqual({ 'tests-lot': a, 'tests-lot-r1': b });
  });

  it('TAG-2-r1 : tag déjà posé sur le même commit, léger ou annoté : rien, code 0', async () => {
    const a = commit('a');
    git(local, 'tag', 'tests-leger', a);
    git(local, 'tag', '-a', '-m', 'annoté', 'tests-annote', a);
    git(local, 'push', '-q', 'origin', '--tags');
    const avant = git(distant, 'show-ref', '--tags');
    lister(`tests-leger ${a}`, `tests-annote ${a}`);
    const r = await poser('archive', ARCHIVE);
    expect(r.code, r.sortie).toBe(0);
    expect(git(distant, 'show-ref', '--tags')).toBe(avant);
  });

  it('TAG-3-r1 : tag déjà posé sur un autre commit : jamais déplacé, les autres posés, code 1', async () => {
    const a = commit('a');
    const b = commit('b');
    git(local, 'push', '-q', 'origin', `${a}:refs/tags/tests-pris`);
    lister(`tests-pris ${b}`, `tests-libre ${b}`);
    const r = await poser('archive', ARCHIVE);
    expect(r.code).toBe(1);
    expect(r.sortie).toContain('tests-pris');
    expect(tagsDistants()).toEqual({ 'tests-pris': a, 'tests-libre': b });
  });

  it('TAG-4-r1 : lignes fautives signalées et non posées, les autres posées, code 1', async () => {
    const a = commit('a');
    git(local, 'checkout', '-q', '-b', 'ailleurs');
    const hors = commit('hors historique');
    git(local, 'checkout', '-q', 'travail');
    lister(
      `tests-court ${a.slice(0, 8)}`,
      'tests-seul',
      `v1.0.0 ${a}`,
      `tests-double ${a}`,
      `tests-double ${a}`,
      `tests-inconnu ${'0'.repeat(39)}1`,
      `tests-hors ${hors}`,
      `tests-bon ${a}`,
    );
    const r = await poser('archive', ARCHIVE);
    expect(r.code).toBe(1);
    for (const n of ['court', 'seul', 'double', 'inconnu', 'hors'])
      expect(r.sortie).toContain(`tests-${n}`);
    expect(r.sortie).toContain('v1.0.0');
    expect(tagsDistants()).toEqual({ 'tests-bon': a });
  });
});

describe('Garde de dépôt et version', () => {
  it('TAG-5-r1 : mauvais dépôt : code 1, aucun tag posé', async () => {
    const a = commit('a');
    lister(`tests-lot ${a}`);
    writeFileSync(join(local, 'package.json'), JSON.stringify({ version: '1.2.3' }));
    for (const [mode, depot] of [
      ['archive', PUBLIC],
      ['archive', ''],
      ['version', ARCHIVE],
      ['version', ''],
    ] as const) {
      const r = await poser(mode, depot);
      expect(r.code, `${mode} dans « ${depot} »`).toBe(1);
      expect(r.sortie).toContain('dépôt');
    }
    expect(tagsDistants()).toEqual({});
  });

  it('TAG-6-r1 : v<version> posé sur HEAD, rien au second passage, jamais déplacé', async () => {
    origine(`https://github.com/${PUBLIC}`);
    commit('a');
    const b = commit('b');
    writeFileSync(join(local, 'package.json'), JSON.stringify({ version: '1.2.3' }));
    const r1 = await poser('version', PUBLIC);
    expect(r1.code, r1.sortie).toBe(0);
    expect(tagsDistants()).toEqual({ 'v1.2.3': b });
    expect((await poser('version', PUBLIC)).code).toBe(0);
    commit('c');
    const r3 = await poser('version', PUBLIC);
    expect(r3.code).toBe(1);
    expect(r3.sortie).toContain('v1.2.3');
    expect(tagsDistants()).toEqual({ 'v1.2.3': b });
  });
});

describe('Adresse d’origin (D-461, SEC-162)', () => {
  it.each([
    ['archive', ARCHIVE, PUBLIC],
    ['version', PUBLIC, ARCHIVE],
  ])(
    'TAG-10 : mode %s, origin absente ou autre que %s : code 1, aucun tag',
    async (mode, bon, autre) => {
      const a = commit('a');
      lister(`tests-lot ${a}`);
      writeFileSync(join(local, 'package.json'), JSON.stringify({ version: '1.2.3' }));
      const refuse = async (cas: string) => {
        const r = await poser(mode, bon);
        expect(r.code, cas).toBe(1);
        expect(r.sortie, cas).toContain('origin');
        expect(tagsDistants(), cas).toEqual({});
      };
      for (const adresse of [
        `https://github.com/${autre}`,
        `https://exemple.test/${bon}`,
        `https://github.com/${bon}-copie`,
        distant,
      ]) {
        origine(adresse);
        await refuse(adresse);
      }
      origine(`https://github.com/${bon}`);
      git(local, 'config', 'remote.origin.pushurl', distant);
      await refuse('pushurl');
      git(local, 'remote', 'remove', 'origin');
      await refuse('sans origin');
    },
  );
});

describe('Workflows et liste du dépôt', () => {
  const lire = (chemin: string) => readFileSync(join(RACINE, chemin), 'utf8');

  it.each([
    ['tags-archive.yml', 'travail', ARCHIVE, 'archive'],
    ['tag-version.yml', 'main', PUBLIC, 'version'],
  ])('TAG-7-r1 : %s (branche %s) est borné à son dépôt', (nom, branche, depot, mode) => {
    const w = lire(`.github/workflows/${nom}`);
    expect(w).toMatch(new RegExp(`^on:\\n  push:\\n    branches: \\[${branche}\\]$`, 'm'));
    expect(w.includes("paths: ['docs/tags.txt']")).toBe(mode === 'archive');
    expect(w).toMatch(/^permissions: \{\}$/m);
    expect(w).toContain(`\n    if: github.repository == '${depot}'\n`);
    // Archive : GitHub refuse au jeton de l'action un tag sur un commit dont les workflows ont changé ;
    // le secret TAGS_TOKEN pousse, le jeton de l'action reste en lecture (D-454).
    const droit = mode === 'archive' ? 'read' : 'write';
    expect(w).toContain(`\n    permissions:\n      contents: ${droit}\n`);
    expect(w.match(/contents:/g)).toHaveLength(1);
    expect(w.includes('token: ${{ secrets.TAGS_TOKEN }}')).toBe(mode === 'archive');
    expect(w).toContain('fetch-depth: 0');
    expect(w).toContain(`run: node scripts/poser-tags.mjs ${mode}`);
    const usages = w.split('\n').filter((l) => /^\s*(- )?uses:/.test(l));
    expect(usages.length).toBeGreaterThan(0);
    for (const l of usages) expect(l).toMatch(/@[0-9a-f]{40}\s+#\s*v\d+\.\d+\.\d+\s*$/);
  });

  it('TAG-8 : docs/tags.txt n’a aucune ligne fautive', async () => {
    const module = (await import(/* @vite-ignore */ script)) as {
      lireListe: (texte: string) => { tags: unknown[]; erreurs: string[] };
    };
    const { tags, erreurs } = module.lireListe(lire('docs/tags.txt'));
    expect(erreurs).toEqual([]);
    expect(tags.length).toBeGreaterThan(0);
  });

  it('TAG-9 : le job de ci.yml ne s’exécute pas dans le dépôt d’archive', () => {
    const job = lire('.github/workflows/ci.yml').split(/^ {2}verify:$/m)[1] ?? '';
    expect(job).toContain(`\n    if: github.repository != '${ARCHIVE}'\n`);
  });
});
