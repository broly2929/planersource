import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RACINE } from './outillage-helpers.js';

// IDU-1 : un identifiant de test n'apparaît pas deux fois (D-307 A). « Un identifiant peut couvrir
// plusieurs tests » (docs/tests.md) : les doublons antérieurs au lot sont figés ci-dessous avec
// leur nombre d'occurrences ; la liste ne grandit pas (choix à ratifier, D-307).
const FIGES: Record<string, number> = {
  'CALC-15': 2,
  'PRJ-23': 2,
  'AUTH-14': 5,
  'AUTH-15': 2,
  'INST-16': 3,
  'INST-12': 5,
  'INST-11': 3,
  'MIG-6': 3,
  'ETW-2': 2,
  'ETW-7': 2,
  'ETW-8': 2,
  'ETW-9': 2,
  'ETW-12': 3,
  'ETW-13': 3,
  'ETW-14': 2,
  'GEO-15': 2,
  'GEO-16': 8,
  'GEO-17': 2,
  'GEO-9': 2,
  'GEO-31': 3,
  'GEO-32': 2,
  'E2E-323': 3,
};

function dossiersDeTests(): string[] {
  const paquets = readdirSync(join(RACINE, 'packages')).map((p) =>
    join(RACINE, 'packages', p, 'test'),
  );
  return [...paquets, join(RACINE, 'scripts/test'), join(RACINE, 'e2e/tests')];
}

function fichiers(dossier: string): string[] {
  let noms: string[];
  try {
    noms = readdirSync(dossier);
  } catch {
    return [];
  }
  return noms.flatMap((n) => {
    const chemin = join(dossier, n);
    if (statSync(chemin).isDirectory()) return fichiers(chemin);
    return /\.tsx?$/.test(n) ? [chemin] : [];
  });
}

/** Premier mot du titre de chaque `it` ou `test`, s'il a la forme d'un identifiant (FAMILLE-n). */
export function identifiants(source: string): string[] {
  const trouves: string[] = [];
  for (const m of source.matchAll(/\b(?:it|test)(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) {
    const id = (m[2] ?? '').split(/\s+/)[0]?.replace(/:$/, '') ?? '';
    if (/^[A-Z][A-Za-z0-9]*-[\w.-]+$/.test(id)) trouves.push(id);
  }
  return trouves;
}

describe('IDU-1 identifiants de test uniques', () => {
  it('aucun identifiant en double hors la liste figée, qui ne grandit pas', () => {
    const compte = new Map<string, number>();
    for (const dossier of dossiersDeTests()) {
      for (const f of fichiers(dossier)) {
        for (const id of identifiants(readFileSync(f, 'utf8')))
          compte.set(id, (compte.get(id) ?? 0) + 1);
      }
    }
    const doublons = [...compte]
      .filter(([id, n]) => n > 1 && n !== FIGES[id])
      .map(([id, n]) => `${id} ×${n}`);
    expect(doublons).toEqual([]);
  });
});
