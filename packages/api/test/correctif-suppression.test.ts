// Correctif suppression (D-327) : SUP-20 à SUP-30. Valeurs : prompt du lot, comportements 2a à 2c et constat 1c.
// Tout refus : empreinte de la base relue, inchangée.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import {
  appel,
  corps,
  creerActeur,
  creerCalendrier,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { equipe } from './pilotage-helpers.js';
import { ajouterTauxEquipe, rattacher } from './taux-helpers.js';

const CHEF_INVALIDE = { erreur: 'Chef de projet invalide' };
const EQUIPE_UTILISEE = { erreur: 'Équipe utilisée : suppression refusée' };
const EQUIPE_TAUX = { erreur: 'Équipe avec des taux' };
const CALENDRIER_UTILISE = { erreur: 'Calendrier par défaut ou utilisé : suppression refusée' };

/** Supprime un utilisateur par l'API (204 attendu). */
async function supprimer(ctx: TestCtx, admin: Acteur, id: number): Promise<void> {
  const res = await appel(ctx, admin).delete(`/api/utilisateurs/${id}`);
  expect(res.statusCode, res.body).toBe(204);
}

/** Refus : code, corps exact, empreinte inchangée. */
async function refus(
  ctx: TestCtx,
  envoi: () => ReturnType<ReturnType<typeof appel>['delete']>,
  code: number,
  attendu: Corps,
  libelle: string,
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoi();
  expect(res.statusCode, `${libelle} ${res.body}`).toBe(code);
  expect(res.json(), libelle).toEqual(attendu);
  expect(await empreinte(ctx), libelle).toEqual(avant);
}

async function historiqueUtilisateur(ctx: TestCtx, id: number, champ: string) {
  const { rows } = await ctx.pool.query<{
    operation: string;
    ancienne_valeur: unknown;
    nouvelle_valeur: unknown;
    utilisateur_id: number;
  }>(
    `SELECT operation, ancienne_valeur, nouvelle_valeur, utilisateur_id FROM historique
      WHERE entite = 'utilisateur' AND entite_id = $1 AND champ = $2`,
    [id, champ],
  );
  return rows;
}

async function ligne(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{ equipe_id: number | null; calendrier_id: number }>(
    'SELECT equipe_id, calendrier_id FROM utilisateur WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

async function existe(ctx: TestCtx, table: 'equipe' | 'calendrier', id: number): Promise<boolean> {
  const { rowCount } = await ctx.pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id]);
  return (rowCount ?? 0) > 0;
}

describe('correctif suppression : équipe et calendrier (D-327 (2a), (2b))', () => {
  const ctx = useTestApp();

  async function monde() {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const u1 = await creerActeur(ctx, 'u1@example.test', 'ressource', true);
    const u2 = await creerActeur(ctx, 'u2@example.test', 'ressource', true);
    return { admin, u1, u2 };
  }

  it('SUP-20 : équipe dont tous les membres sont supprimés → 204, membres détachés avec historique', async () => {
    const { admin, u1, u2 } = await monde();
    const eq = await equipe(ctx, 'Équipe fantôme');
    await rattacher(ctx, u1.id, eq);
    await rattacher(ctx, u2.id, eq);
    await supprimer(ctx, admin, u1.id);
    await supprimer(ctx, admin, u2.id);
    const res = await appel(ctx, admin).delete(`/api/equipes/${eq}`);
    expect(res.statusCode, res.body).toBe(204);
    expect(res.body).toBe('');
    expect(await existe(ctx, 'equipe', eq)).toBe(false);
    for (const u of [u1, u2]) {
      expect((await ligne(ctx, u.id)).equipe_id).toBeNull();
      const h = await historiqueUtilisateur(ctx, u.id, 'equipe_id');
      expect(h).toEqual([
        {
          operation: 'modification',
          ancienne_valeur: eq,
          nouvelle_valeur: null,
          utilisateur_id: admin.id,
        },
      ]);
    }
  });

  it('SUP-21 : équipe avec un membre non supprimé et un supprimé → 409, base inchangée', async () => {
    const { admin, u1, u2 } = await monde();
    const eq = await equipe(ctx, 'Équipe mixte');
    await rattacher(ctx, u1.id, eq);
    await rattacher(ctx, u2.id, eq);
    await supprimer(ctx, admin, u2.id);
    await refus(
      ctx,
      () => appel(ctx, admin).delete(`/api/equipes/${eq}`),
      409,
      EQUIPE_UTILISEE,
      'équipe mixte',
    );
    expect((await ligne(ctx, u2.id)).equipe_id).toBe(eq);
    expect(await existe(ctx, 'equipe', eq)).toBe(true);
  });

  it('SUP-22 : équipe avec des taux et un membre supprimé → 409 « Équipe avec des taux », base inchangée', async () => {
    const { admin, u1 } = await monde();
    const eq = await equipe(ctx, 'Équipe taxée');
    await rattacher(ctx, u1.id, eq);
    await ajouterTauxEquipe(ctx, admin, eq, { debut: '2028-01-01', montant: 600 });
    await supprimer(ctx, admin, u1.id);
    await refus(
      ctx,
      () => appel(ctx, admin).delete(`/api/equipes/${eq}`),
      409,
      EQUIPE_TAUX,
      'équipe avec taux',
    );
    expect((await ligne(ctx, u1.id)).equipe_id).toBe(eq);
  });

  it('SUP-23 : calendrier utilisé seulement par des supprimés → 204, ils passent au calendrier par défaut avec historique', async () => {
    const { admin, u1, u2 } = await monde();
    const cal = (await creerCalendrier(ctx, admin)).id;
    const { rows } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM calendrier WHERE est_defaut',
    );
    const defaut = rows[0]!.id;
    for (const u of [u1, u2]) {
      await ctx.pool.query('UPDATE utilisateur SET calendrier_id = $2 WHERE id = $1', [u.id, cal]);
    }
    await supprimer(ctx, admin, u1.id);
    await supprimer(ctx, admin, u2.id);
    const res = await appel(ctx, admin).delete(`/api/calendriers/${cal}`);
    expect(res.statusCode, res.body).toBe(204);
    expect(await existe(ctx, 'calendrier', cal)).toBe(false);
    for (const u of [u1, u2]) {
      expect((await ligne(ctx, u.id)).calendrier_id).toBe(defaut);
      const h = await historiqueUtilisateur(ctx, u.id, 'calendrier_id');
      expect(h).toEqual([
        {
          operation: 'modification',
          ancienne_valeur: cal,
          nouvelle_valeur: defaut,
          utilisateur_id: admin.id,
        },
      ]);
    }
  });

  it('SUP-24 : calendrier utilisé par un non supprimé et un supprimé → 409, base inchangée', async () => {
    const { admin, u1, u2 } = await monde();
    const cal = (await creerCalendrier(ctx, admin)).id;
    for (const u of [u1, u2]) {
      await ctx.pool.query('UPDATE utilisateur SET calendrier_id = $2 WHERE id = $1', [u.id, cal]);
    }
    await supprimer(ctx, admin, u2.id);
    await refus(
      ctx,
      () => appel(ctx, admin).delete(`/api/calendriers/${cal}`),
      409,
      CALENDRIER_UTILISE,
      'calendrier mixte',
    );
    expect((await ligne(ctx, u2.id)).calendrier_id).toBe(cal);
  });

  it('SUP-25 : calendrier par défaut (utilisé par un supprimé) → 409, base inchangée', async () => {
    const { admin, u1 } = await monde();
    await supprimer(ctx, admin, u1.id);
    const { rows } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM calendrier WHERE est_defaut',
    );
    const defaut = rows[0]!.id;
    await refus(
      ctx,
      () => appel(ctx, admin).delete(`/api/calendriers/${defaut}`),
      409,
      CALENDRIER_UTILISE,
      'calendrier par défaut',
    );
  });
});

describe('correctif suppression : chef d’un modèle, projet clos (D-327 (2c), (1c))', () => {
  const ctx = useTestApp();

  async function monde() {
    const a = await creerActeur(ctx, 'a@example.test', 'administrateur');
    const b = await creerActeur(ctx, 'b@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const res = await appel(ctx, a).post('/api/modeles', {
      code: 'M1',
      nom: 'Modèle un',
      date_debut: '2027-01-04',
    });
    expect(res.statusCode, res.body).toBe(201);
    const modele = corps(res) as Corps & { id: number };
    expect(modele.chef_id).toBe(a.id);
    return { a, b, chef, alice, modele };
  }

  const patch = (ctx2: TestCtx, par: Acteur, id: number, chefId: number) =>
    appel(ctx2, par).patch(`/api/projets/${id}`, { chef_id: chefId });

  it('SUP-26 : chef d’un modèle remplacé par un autre administrateur actif → 200', async () => {
    const { a, b, modele } = await monde();
    const res = await patch(ctx, a, modele.id, b.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).chef_id).toBe(b.id);
    const { rows } = await ctx.pool.query('SELECT chef_id FROM projet WHERE id = $1', [modele.id]);
    expect(rows[0].chef_id).toBe(b.id);
  });

  it('SUP-27 : chef d’un modèle vers un chef de projet, un administrateur inactif ou supprimé → 422, base inchangée', async () => {
    const { a, b, chef, modele } = await monde();
    const inactif = await creerActeur(ctx, 'inactif@example.test', 'administrateur');
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [inactif.id]);
    const supprime = await creerActeur(ctx, 'supprime@example.test', 'administrateur');
    await supprimer(ctx, b, supprime.id);
    for (const [cible, libelle] of [
      [chef.id, 'chef de projet'],
      [inactif.id, 'administrateur inactif'],
      [supprime.id, 'administrateur supprimé'],
    ] as const) {
      await refus(ctx, () => patch(ctx, a, modele.id, cible), 422, CHEF_INVALIDE, libelle);
    }
  });

  it('SUP-28 : projet ordinaire inchangé : chef de projet accepté, ressource refusée (422, base inchangée)', async () => {
    const { a, chef, alice } = await monde();
    const p = await creerProjet(ctx, a, { chef_id: a.id });
    const ok = await patch(ctx, a, p.id, chef.id);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(corps(ok).chef_id).toBe(chef.id);
    await refus(ctx, () => patch(ctx, a, p.id, alice.id), 422, CHEF_INVALIDE, 'ressource');
  });

  it('SUP-29 : projet clos : changement de chef par l’administrateur → 200', async () => {
    const { a, chef } = await monde();
    const p = await creerProjet(ctx, a, { chef_id: a.id });
    const clos = await appel(ctx, a).patch(`/api/projets/${p.id}`, { clos: true });
    expect(clos.statusCode, clos.body).toBe(200);
    const res = await patch(ctx, a, p.id, chef.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).chef_id).toBe(chef.id);
    expect(corps(res).clos).toBe(true);
  });

  it('SUP-30 : parcours : A crée un modèle, sa suppression est refusée, chef passé à B, suppression de A → 204', async () => {
    const { a, b, modele } = await monde();
    await refus(
      ctx,
      () => appel(ctx, b).delete(`/api/utilisateurs/${a.id}`),
      422,
      {
        erreur: expect.any(String) as unknown as string,
        code: 'utilisateur_bloque',
        motifs: {
          chef_projet: [{ id: modele.id, code: 'M1', nom: 'Modèle un' }],
        },
      },
      'A chef du modèle',
    );
    const res = await patch(ctx, b, modele.id, b.id);
    expect(res.statusCode, res.body).toBe(200);
    await supprimer(ctx, b, a.id);
    const { rows } = await ctx.pool.query('SELECT chef_id FROM projet WHERE id = $1', [modele.id]);
    expect(rows[0].chef_id).toBe(b.id);
  });
});
