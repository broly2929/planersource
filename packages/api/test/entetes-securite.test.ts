// Lot securite-5 (D-410 (1)), SEC-8 et ligne « CSP future » (D-378) : SHD-1 à SHD-3.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { testConfig, useTestApp } from './helpers.js';

const WEB = resolve(import.meta.dirname, '../../web');
const empreinte = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

/** Contenu des scripts en ligne (sans attribut src) d'un document HTML. */
function scriptsEnLigne(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
}

const directive = (csp: string, nom: string): string[] | undefined =>
  csp
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find((d) => d[0] === nom)
    ?.slice(1);

describe('En-têtes de sécurité (SEC-8, D-410 (1))', () => {
  const ctx = useTestApp();
  const apps: FastifyInstance[] = [];
  const dossiers: string[] = [];
  afterEach(async () => {
    for (const a of apps.splice(0)) await a.close();
    for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  async function avecWeb(index: string): Promise<FastifyInstance> {
    const dossier = mkdtempSync(join(tmpdir(), 'ps-web-'));
    dossiers.push(dossier);
    writeFileSync(join(dossier, 'index.html'), index);
    mkdirSync(join(dossier, 'assets'));
    writeFileSync(join(dossier, 'assets', 'app.js'), 'console.log(1);');
    const app = buildApp({ pool: ctx.pool, config: testConfig(), dossierWeb: dossier });
    apps.push(app);
    await app.ready();
    return app;
  }

  function verifierEntetes(h: Record<string, unknown>): string {
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['referrer-policy']).toBe('same-origin');
    const csp = String(h['content-security-policy']);
    expect(directive(csp, 'default-src')).toEqual(["'self'"]);
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'object-src')).toEqual(["'none'"]);
    expect(directive(csp, 'base-uri')).toEqual(["'self'"]);
    expect(directive(csp, 'form-action')).toEqual(["'self'"]);
    return csp;
  }

  it('SHD-1 : réponses de l’API (200, 401, 404) avec les en-têtes de sécurité', async () => {
    for (const url of ['/api/version', '/api/projets', '/api/inconnue']) {
      const res = await ctx.app.inject({ method: 'GET', url });
      verifierEntetes(res.headers);
    }
  });

  it('SHD-2 : front servi : mêmes en-têtes, empreinte de chaque script en ligne, ni unsafe-inline ni unsafe-eval', async () => {
    const mode = 'var a = 1;';
    const autre = 'var b = 2;';
    const app = await avecWeb(
      `<!doctype html><html><head><script>${mode}</script><script>${autre}</script></head><body><script type="module" src="/assets/app.js"></script></body></html>`,
    );
    for (const url of ['/', '/projets/12', '/assets/app.js']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
      const csp = verifierEntetes(res.headers);
      const script = directive(csp, 'script-src')!;
      expect(script).toContain("'self'");
      expect(script).toContain(empreinte(mode));
      expect(script).toContain(empreinte(autre));
      expect(script).not.toContain("'unsafe-inline'");
      expect(script).not.toContain("'unsafe-eval'");
    }
  });

  it('SHD-3 : build de production : l’empreinte annoncée est celle du script en ligne du fichier servi', async () => {
    const sortie = mkdtempSync(join(tmpdir(), 'ps-build-'));
    dossiers.push(sortie);
    execFileSync(
      'npx',
      ['vite', 'build', '--outDir', sortie, '--emptyOutDir', '--logLevel', 'error'],
      {
        cwd: WEB,
        stdio: 'pipe',
        timeout: 150_000,
      },
    );
    const app = buildApp({ pool: ctx.pool, config: testConfig(), dossierWeb: sortie });
    apps.push(app);
    await app.ready();
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    const servi = res.body;
    expect(servi).toBe(readFileSync(join(sortie, 'index.html'), 'utf8'));
    const scripts = scriptsEnLigne(servi);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('planersource-mode');
    const csp = verifierEntetes(res.headers);
    const script = directive(csp, 'script-src')!;
    expect(script).toContain(empreinte(scripts[0]!));
    expect(script).not.toContain("'unsafe-inline'");
    // `style-src-elem` admet `unsafe-inline` (élément <style> des dialogues Radix) : D-410, « Choix à ratifier ».
    expect(directive(csp, 'style-src-elem')).toEqual(["'self'", "'unsafe-inline'"]);
    for (const nom of ['img-src', 'style-src', 'connect-src']) {
      const sources = directive(csp, nom) ?? directive(csp, 'default-src')!;
      for (const s of sources) expect(["'self'", 'blob:', 'data:'], `${nom} ${s}`).toContain(s);
    }
  }, 180_000);
});
