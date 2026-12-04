// Signatures du diagnostic des ordres de base de test (D-330 (6)). Implémentation : diagnostic-base.mjs.
export interface ClientRequete {
  query(ordre: string, valeurs?: unknown[]): Promise<unknown>;
}
/** Exécute `ordre` ; en cas d'échec, lève une erreur qui porte SQLSTATE, message et sessions connectées à `bases`. */
export function executerAvecDiagnostic<R = { rows: Record<string, unknown>[] }>(
  client: ClientRequete,
  ordre: string,
  bases: string[],
): Promise<R>;
