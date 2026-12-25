// Lot occupation (D-527) : dimensions « Projet de niveau 1 » et « Projet de niveau 2 » (SPEC §12.8 point 3), SPN-1.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, creerActeur } from './lot1-helpers.js';
import { imputer } from './pilotage-helpers.js';
import {
  activite,
  assigner,
  compact,
  corps,
  creerProjetSql,
  J,
  lire,
} from './sur-mesure-helpers.js';

describe('Vue sur mesure, niveaux de projet (§12.8 point 3)', () => {
  const ctx = useTestApp(() => J);

  it('SPN-1 : cumul des sous-projets dans leur baseline, sans double compte ; export', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const projet = (code: string, parent?: number) =>
      creerProjetSql(ctx, code, `Nom ${code}`, chef.id, parent === undefined ? {} : { parent });
    const programme = await projet('PROG');
    const bl2 = await projet('BL2', programme);
    const bl1 = await projet('BL1', programme);
    const sous = await projet('BL1-S', bl1);
    const fond = await projet('BL1-S-F', sous);
    const seul = await projet('AUTRE');
    for (const [p, charge] of [
      [programme, 1],
      [bl2, 2],
      [bl1, 4],
      [sous, 8],
      [fond, 16],
      [seul, 32],
    ] as const) {
      const a = await activite(ctx, p, 'Tâche', 1);
      const s = await assigner(ctx, p, a, alice.id);
      // au plus 10 j par imputation : charge répartie sur plusieurs jours
      for (let reste = charge as number, j = 1; reste > 0; reste -= 8, j += 1) {
        await imputer(ctx, s, `2027-01-${String(j).padStart(2, '0')}`, Math.min(reste, 8));
      }
    }
    for (const qui of [admin, chef]) {
      expect(
        compact(corps(await lire(ctx, qui, 'lignes=projet-1,projet-2&valeur=impute'))),
      ).toEqual({
        colonnes: [],
        lignes: [
          ['AUTRE · Nom AUTRE', 'AUTRE · Nom AUTRE', 32],
          ['PROG · Nom PROG', 'BL1 · Nom BL1', 28],
          ['PROG · Nom PROG', 'BL2 · Nom BL2', 2],
          ['PROG · Nom PROG', 'PROG · Nom PROG', 1],
        ],
        totaux: [63],
      });
    }
    // le filtre par projet garde le niveau : BL1 est toujours dans PROG
    expect(
      compact(corps(await lire(ctx, admin, `lignes=projet-1,projet&valeur=impute&projet=${sous}`))),
    ).toMatchObject({
      lignes: [
        ['PROG · Nom PROG', 'BL1-S · Nom BL1-S', 8],
        ['PROG · Nom PROG', 'BL1-S-F · Nom BL1-S-F', 16],
      ],
    });
    const csv = await appel(ctx, admin).get(
      '/api/pilotage/sur-mesure/export?lignes=projet-1,projet-2&valeur=impute',
    );
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.body).toContain('Projet de niveau 1;Projet de niveau 2;Charge imputée à date (j)');
    expect(csv.body).toContain('PROG · Nom PROG;BL1 · Nom BL1;28');
  });
});
