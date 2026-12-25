// Lots interco (SPEC §14) : base remise à zéro et accès à la base des e2e.
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

export async function enBase<T extends pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

export async function remettreInterco(): Promise<void> {
  await remettreAdminSeul6b();
  for (const table of ['jeton_instance', 'instance_distante']) {
    await enBase(
      `DO $$ BEGIN IF to_regclass('${table}') IS NOT NULL THEN DELETE FROM ${table}; END IF; END $$`,
    );
  }
}
