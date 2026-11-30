// Lot etale-2 (D-297 (3)) : jeu de démonstration, ETA-15. Une activité ETAL d'alice entre deux jalons fixes de
// DEMO-R, pour la recette. Révision ETA-15-r1 (D-299) : assignation en charge depuis le taux. Révision ETA-15-r2
// (D-301) : la fin est de nouveau avant « Revue finale », sans drapeau `retard`.
import { describe, expect, it } from 'vitest';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { remplirDemo } from '../src/demo/remplir.js';
import { useTestApp } from './helpers.js';

const LUNDI = '2027-01-04';

describe('jeu de démonstration, activité étalée (D-297 (3))', () => {
  const ctx = useTestApp(() => '2027-01-20');

  it('ETA-15-r2 : « Accompagnement » ETAL d’alice à 20 % en charge depuis le taux, entre « Mise en service » et « Revue finale », sans retard (D-301)', async () => {
    await creerAdminDeDeveloppement(
      ctx.pool,
      { nodeEnv: 'development' },
      { warn: () => undefined },
    );
    await remplirDemo(ctx.app, { lundi: LUNDI });
    const { rows } = await ctx.pool.query<{
      projet: string;
      apres: string;
      type_apres: string;
      date_apres: string;
      avant: string;
      type_avant: string;
      date_avant: string;
      login: string;
      taux: string;
      depuis_taux: boolean;
      debut: string;
      fin: string;
      drapeaux: string[];
    }>(
      `SELECT p.code AS projet, ea.nom AS apres, ja.type AS type_apres, ja.date_planifiee::text AS date_apres,
              eb.nom AS avant, jb.type AS type_avant, jb.date_planifiee::text AS date_avant,
              u.login, s.taux::text AS taux, s.charge_depuis_taux AS depuis_taux, a.debut_planifie::text AS debut, a.fin_planifiee::text AS fin,
              a.drapeaux
         FROM activite a JOIN element e ON e.id = a.id JOIN projet p ON p.id = e.projet_id
         JOIN element ea ON ea.id = a.borne_apres_id JOIN jalon ja ON ja.id = ea.id
         JOIN element eb ON eb.id = a.borne_avant_id JOIN jalon jb ON jb.id = eb.id
         JOIN assignation s ON s.activite_id = a.id JOIN utilisateur u ON u.id = s.ressource_id
        WHERE a.mode = 'ETAL' AND e.nom = 'Accompagnement'`,
    );
    expect(rows).toHaveLength(1);
    const x = rows[0]!;
    expect([x.projet, x.apres, x.type_apres, x.avant, x.type_avant, x.login, x.taux]).toEqual([
      'DEMO-R',
      'Mise en service',
      'fixe',
      'Revue finale',
      'fixe',
      'alice',
      '20.00',
    ]);
    expect(x.debut > x.date_apres).toBe(true);
    // D-301 (révision -r2) : fin planifiée avant la date de « Revue finale », sans drapeau `retard`.
    expect(x.fin < x.date_avant).toBe(true);
    expect(x.drapeaux).not.toContain('retard');
    expect(x.depuis_taux).toBe(true);
  });
});
