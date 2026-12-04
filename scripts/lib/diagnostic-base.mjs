/**
 * Diagnostic des ordres de base de test (D-330 (6)) : `CREATE` et `DROP DATABASE` échouent parfois sur la
 * suite complète (`savegarde.test.ts`), message jamais relevé. En cas d'échec, l'erreur levée porte l'ordre,
 * le SQLSTATE, le message d'origine et les sessions connectées aux bases nommées (`pg_stat_activity`).
 * Instrumentation seulement : aucune reprise, l'échec reste un échec.
 */
export async function executerAvecDiagnostic(client, ordre, bases) {
  try {
    return await client.query(ordre);
  } catch (e) {
    let sessions;
    try {
      const { rows } = await client.query(
        `SELECT datname, pid, usename, application_name, backend_type, state, backend_start::text
           FROM pg_stat_activity WHERE datname = ANY($1::text[]) AND pid <> pg_backend_pid()`,
        [bases],
      );
      sessions = JSON.stringify(rows);
    } catch (e2) {
      sessions = `sessions illisibles : ${e2?.message ?? e2}`;
    }
    const code = e?.code ?? '?';
    const erreur = new Error(
      `${ordre} : SQLSTATE ${code} : ${e?.message ?? e} ; sessions connectées à ${bases.join(', ')} : ${sessions}`,
      { cause: e },
    );
    erreur.code = e?.code;
    throw erreur;
  }
}
