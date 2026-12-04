import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exigerBaseTest, verifierBaseTest } from '../lib/garde-base-test.mjs';
import { RACINE } from './outillage-helpers.js';

// DGB-1 à DGB-4 (D-330 (6)) : instrumentation des ordres de base de test (`CREATE` et `DROP DATABASE`),
// pour relever SQLSTATE et sessions connectées à la prochaine occurrence d'un échec intermittent.
const dgb = () => import('../lib/diagnostic-base.mjs');

const envRacine = join(RACINE, '.env');
if (existsSync(envRacine)) process.loadEnvFile(envRacine);

describe('DGB diagnostic des ordres de base de test', () => {
  const maintenance = exigerBaseTest(process.env);
  const prefixe = new URL(maintenance).pathname.slice(1).replace(/_test$/, '');
  const base = `${prefixe}_essaidgb_test`;
  const urlBase = verifierBaseTest(
    (() => {
      const u = new URL(maintenance);
      u.pathname = `/${base}`;
      return u.toString();
    })(),
  );
  let admin: pg.Client;
  const existe = async () =>
    (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [base])).rowCount;

  // Révision r2 (D-271, D-330) : `WITH (FORCE)` est refusé en 42501 quand un autovacuum est connecté à la base
  // (D-315 (c)) ; un DROP sans FORCE le fait arrêter par PostgreSQL. Seul reste possible un 55006 bref, le
  // temps que la session témoin de DGB-3 se termine : 3 tentatives à 500 ms. Ordres instrumentés (D-330 (6)).
  async function supprimer() {
    const { executerAvecDiagnostic } = await dgb();
    for (let i = 1; ; i++) {
      try {
        await executerAvecDiagnostic(admin, `DROP DATABASE IF EXISTS ${base}`, [base]);
        return;
      } catch (e) {
        if ((e as { code?: string }).code !== '55006' || i === 3) throw e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: maintenance });
    await admin.connect();
    await supprimer();
    const { executerAvecDiagnostic } = await dgb();
    await executerAvecDiagnostic(admin, `CREATE DATABASE ${base}`, [base, 'template1']);
  });
  afterAll(async () => {
    await supprimer();
    await admin.end();
  });

  it('DGB-1 : ordre réussi → résultat rendu tel quel', async () => {
    const { executerAvecDiagnostic } = await dgb();
    const r = await executerAvecDiagnostic(admin, 'SELECT 41 + 1 AS n', [base]);
    expect(r.rows).toEqual([{ n: 42 }]);
  });

  it('DGB-2 : CREATE DATABASE d’une base existante → 42P04, ordre, SQLSTATE et message d’origine', async () => {
    const { executerAvecDiagnostic } = await dgb();
    const ordre = `CREATE DATABASE ${base}`;
    const e = await executerAvecDiagnostic(admin, ordre, [base]).then(
      () => null,
      (x: unknown) => x as Error & { code?: string; cause?: Error & { code?: string } },
    );
    expect(e).not.toBeNull();
    expect(e!.code).toBe('42P04');
    expect(e!.message).toContain(ordre);
    expect(e!.message).toContain('SQLSTATE 42P04');
    expect(e!.message).toContain(e!.cause!.message);
    expect(e!.cause!.code).toBe('42P04');
    expect(await existe()).toBe(1);
  });

  it('DGB-3 : DROP sans FORCE, session « dgb-temoin » connectée → 55006, session listée, base gardée', async () => {
    const { executerAvecDiagnostic } = await dgb();
    const temoin = new pg.Client({ connectionString: urlBase, application_name: 'dgb-temoin' });
    await temoin.connect();
    try {
      const pid = (await temoin.query<{ p: number }>('SELECT pg_backend_pid() AS p')).rows[0]!.p;
      const e = await executerAvecDiagnostic(admin, `DROP DATABASE ${base}`, [base]).then(
        () => null,
        (x: unknown) => x as Error & { code?: string },
      );
      expect(e).not.toBeNull();
      expect(e!.code).toBe('55006');
      expect(e!.message).toContain('dgb-temoin');
      expect(e!.message).toContain(String(pid));
    } finally {
      await temoin.end();
    }
    expect(await existe()).toBe(1);
  });

  it('DGB-4 : lecture des sessions en échec → code et message d’origine, « sessions illisibles »', async () => {
    const { executerAvecDiagnostic } = await dgb();
    const origine = Object.assign(new Error('base occupée'), { code: '55006' });
    const appels: string[] = [];
    const client = {
      query: async (sql: string) => {
        appels.push(sql);
        if (appels.length === 1) throw origine;
        throw new Error('connexion perdue');
      },
    };
    const e = await executerAvecDiagnostic(client, 'DROP DATABASE x_test', ['x_test']).then(
      () => null,
      (x: unknown) => x as Error & { code?: string; cause?: unknown },
    );
    expect(e).not.toBeNull();
    expect(e!.code).toBe('55006');
    expect(e!.cause).toBe(origine);
    expect(e!.message).toContain('base occupée');
    expect(e!.message).toContain('sessions illisibles');
    expect(e!.message).toContain('connexion perdue');
    expect(appels).toHaveLength(2);
  });
});
