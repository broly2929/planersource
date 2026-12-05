import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const script = new URL('../tests-flaky.mjs', import.meta.url).pathname;

const CHEMIN_CONFIG = new URL('../../e2e/playwright.config.ts', import.meta.url).href;
type ConfigPw = { retries?: number; reporter?: unknown };

async function chargerConfig(ci: string | undefined): Promise<ConfigPw> {
  const avant = process.env.CI;
  if (ci === undefined) delete process.env.CI;
  else process.env.CI = ci;
  try {
    vi.resetModules();
    return ((await import(/* @vite-ignore */ CHEMIN_CONFIG)) as { default: ConfigPw }).default;
  } finally {
    if (avant === undefined) delete process.env.CI;
    else process.env.CI = avant;
  }
}

const reporters = (c: ConfigPw): string[] =>
  Array.isArray(c.reporter) ? (c.reporter as unknown[][]).map((r) => String(r[0])) : [];

describe('Relance des e2e sur la CI (D-366)', () => {
  it('CI-2 : la config donne retries 1 avec CI=1 et 0 sans CI', async () => {
    expect((await chargerConfig('1')).retries).toBe(1);
    expect((await chargerConfig(undefined)).retries).toBe(0);
  });

  it('CI-3 : le reporter JSON est présent sur la CI seulement, le reporter actuel est gardé', async () => {
    const ci = await chargerConfig('1');
    expect(reporters(ci)).toContain('json');
    expect(reporters(ci)).toContain('dot');
    expect(JSON.stringify(ci.reporter)).toContain('test-results/resultats.json');
    expect(reporters(await chargerConfig(undefined))).not.toContain('json');
  });

  describe('script tests-flaky', () => {
    let dossier: string;
    beforeEach(() => {
      dossier = mkdtempSync(join(tmpdir(), 'flaky-'));
    });
    afterEach(() => vi.resetModules());

    const test = (titre: string, ligne: number, statuts: string[], final: string, msg = '') => ({
      title: titre,
      file: 'tests/a.spec.ts',
      line: ligne,
      tests: [
        {
          status: final,
          results: statuts.map((s) => ({
            status: s,
            error: s === 'passed' ? undefined : { message: msg },
          })),
        },
      ],
    });
    const lancer = (json: string) =>
      spawnSync('node', [script, '--json', json, '--sortie', dossier], { encoding: 'utf8' });

    it('CI-4 : un passé, un flaky, un échoué : une seule ligne ::warning, flaky.txt du flaky seul, code 0', () => {
      const msg = 'Erreur\nsur plusieurs lignes ' + 'x'.repeat(400);
      const json = join(dossier, 'r.json');
      writeFileSync(
        json,
        JSON.stringify({
          suites: [
            {
              title: 'a.spec.ts',
              specs: [],
              suites: [
                {
                  title: 'groupe',
                  specs: [
                    test('cas passé', 10, ['passed'], 'expected'),
                    test('cas flaky', 20, ['failed', 'passed'], 'flaky', msg),
                    test('cas échoué', 30, ['failed', 'failed'], 'unexpected', 'rouge'),
                  ],
                },
              ],
            },
          ],
        }),
      );
      const r = lancer(json);
      expect(r.status).toBe(0);
      const lignes = r.stdout.split('\n').filter((l) => l.startsWith('::warning'));
      expect(lignes).toHaveLength(1);
      expect(lignes[0] ?? '').toMatch(
        /^::warning title=E2E flaky::tests\/a\.spec\.ts:20 › cas flaky \(1er essai : Erreur sur plusieurs lignes x+\)$/,
      );
      const message = /1er essai : (.*)\)$/.exec(lignes[0]!)?.[1] ?? '';
      expect(message.length).toBeLessThanOrEqual(300);
      const txt = readFileSync(join(dossier, 'flaky.txt'), 'utf8');
      expect(txt).toContain('cas flaky');
      expect(txt).not.toContain('cas passé');
      expect(txt).not.toContain('cas échoué');
    });

    it('CI-7 : ANSI retirés, `%` et sauts de ligne échappés dans le ::warning, flaky.txt sans ANSI et non échappé (D-368)', () => {
      const msg = '\u001b[31mExpected 100%\u001b[39m\n\u001b[2mReceived\u001b[22m 50%';
      const json = join(dossier, 'r.json');
      writeFileSync(
        json,
        JSON.stringify({
          suites: [
            {
              title: 'a.spec.ts',
              specs: [test('cas ansi\r\nsuite', 40, ['failed', 'passed'], 'flaky', msg)],
              suites: [],
            },
          ],
        }),
      );
      const r = lancer(json);
      expect(r.status).toBe(0);
      const lignes = r.stdout.split('\n').filter((l) => l.startsWith('::warning'));
      expect(lignes).toEqual([
        '::warning title=E2E flaky::tests/a.spec.ts:40 › cas ansi%0D%0Asuite (1er essai : Expected 100%25 Received 50%25)',
      ]);
      expect(r.stdout).not.toContain('\u001b');
      const txt = readFileSync(join(dossier, 'flaky.txt'), 'utf8');
      expect(txt).not.toContain('\u001b');
      expect(txt).toContain('(1er essai : Expected 100% Received 50%)');
      expect(txt).not.toContain('%25');
      expect(txt).not.toContain('%0D');
    });

    it('CI-5 : JSON absent : une ligne affichée, code 0, pas de ::warning', () => {
      const r = lancer(join(dossier, 'absent.json'));
      expect(r.status).toBe(0);
      expect(r.stdout.trim().split('\n')).toHaveLength(1);
      expect(r.stdout).not.toContain('::warning');
      expect(existsSync(join(dossier, 'flaky.txt'))).toBe(false);
    });
  });

  it('CI-6 : le workflow a une étape « Tests flaky » en if: always() après test:e2e, et l’artefact en if: always()', () => {
    const e2e = workflow.indexOf('run: npm run test:e2e');
    const etape = workflow.indexOf('- name: Tests flaky');
    expect(e2e).toBeGreaterThan(0);
    expect(etape).toBeGreaterThan(e2e);
    const bloc = workflow.slice(etape).split(/\n {6}- /)[0];
    expect(bloc).toMatch(/if: always\(\)/);
    expect(bloc).toContain('node scripts/tests-flaky.mjs');
    const art = workflow.indexOf('- name: Résultats Playwright');
    const blocArt = workflow.slice(art).split(/\n {6}- /)[0];
    expect(blocArt).toMatch(/if: always\(\)/);
    expect(blocArt).toContain('name: playwright-test-results');
  });
});
