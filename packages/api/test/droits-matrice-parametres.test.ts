// Lot droits-matrice, ratification D-396 : case MAT-67 de la matrice des droits (SPEC §2 « Matrice des droits
// (D-395) »). MPR-1 (docs/tests.md). Règle recopiée de SPEC §8 « Paramètres » point 0 : lecture et écriture des
// paramètres réservées à l'administrateur ; le leader métier reçoit 403 et la base ne change pas.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { creerActeur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import { lire, patcher, refusParametres } from './parametres-helpers.js';

describe('Paramètres : leader métier (D-396, MAT-67)', () => {
  const ctx = useTestApp(() => '2027-02-15');

  it('MPR-1 : GET et PATCH /api/parametres : 403 pour le leader métier, base, historique et cache inchangés', async () => {
    const leader = await creerActeur(ctx, 'leader@param.fr', LEADER);
    const lecture = await refusParametres(ctx, 403, () => lire(ctx, leader), 'GET leader');
    expect(lecture.json()).toEqual({ erreur: 'Interdit' });
    const ecriture = await refusParametres(
      ctx,
      403,
      () => patcher(ctx, leader, { monnaie: 'USD' }),
      'PATCH leader',
    );
    expect(ecriture.json()).toEqual({ erreur: 'Interdit' });
  });
});
