// Lot droits-liste-blanche (D-432) : RLB-2, RLB-11 (docs/tests.md, section « Lot droits-liste-blanche »).
// Règle recopiée de SPEC §2 « Rôles en liste blanche (droits-liste-blanche, D-432) » : chaque contrôle de rôle des
// écrans nomme les rôles permis (`litProjets`, `voitMontants`, `packages/web/src/droits.ts`).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../src');
// Révision -r1 (SEC-141, D-432) : fichier entier, espaces et sauts de ligne réduits, deux sortes de guillemets,
// `==`, `!=`, `<>` (SQL), `case` et `includes`.
const COMPARAISON =
  /\brole\s*(?:[!=]==?|<>)\s*["']ressource["']|["']ressource["']\s*(?:[!=]==?|<>)\s*[\w.?!]*role\b|\bcase\s*["']ressource["']\s*:|["']ressource["']\s*\]\s*\.includes\s*\(/;

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.tsx?$/.test(p) ? [p] : [];
  });
}

describe('RLB-2 garde-fou des écrans', () => {
  it('RLB-2', () => {
    const fautes = fichiers(SRC)
      .map((f) => relative(SRC, f).split('\\').join('/'))
      .filter((r) => r !== 'droits.ts')
      .flatMap((r) => {
        const texte = readFileSync(join(SRC, r), 'utf8');
        const plat = texte.replace(/\s+/g, ' ');
        return [
          ...[...plat.matchAll(new RegExp(COMPARAISON.source, 'g'))].map((m) => `${r}: ${m[0]}`),
          ...(texte.includes('useEstLeader') ? [`${r}: useEstLeader`] : []),
        ];
      });
    const droits = readFileSync(join(SRC, 'droits.ts'), 'utf8');
    expect(fautes).toEqual([]);
    expect(droits.includes('useEstLeader')).toBe(false);
  });
});

describe('RLB-11 litProjets et voitMontants (écran)', () => {
  it('RLB-11', async () => {
    const d = (await import('../src/droits')) as unknown as {
      litProjets: (role: string) => boolean;
      voitMontants: (role: string) => boolean;
    };
    expect(
      ['administrateur', 'chef_de_projet', 'leader_metier', 'ressource', 'inconnu'].map(
        d.litProjets,
      ),
    ).toEqual([true, true, true, false, false]);
    expect(
      ['administrateur', 'chef_de_projet', 'leader_metier', 'ressource', 'inconnu'].map(
        d.voitMontants,
      ),
    ).toEqual([true, true, false, false, false]);
  });
});
