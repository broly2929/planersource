// Lot charge-equipe-2 (D-446) : périodes d'efficacité d'une ressource. EFA-1 à EFA-4.
// Valeurs attendues recopiées de SPEC §5.6 « EQUIPE, API et stockage (charge-equipe-2, D-446) », point 3.
import { describe, expect, it } from 'vitest';
import { useTestApp, type Role, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { refus } from './taux-helpers.js';

const url = (id: number | string) => `/api/utilisateurs/${id}/efficacites`;
const urlUne = (id: number | string) => `/api/efficacites/${id}`;
const INTERDIT = { erreur: 'Interdit' };
const INVALIDE = { erreur: 'Données invalides' };
const NON_RESSOURCE = { erreur: 'Seule une ressource a une efficacité' };
const FIN_AVANT_DEBUT = { erreur: 'La date de fin précède la date de début' };
const CHEVAUCHEMENT = {
  erreur: "Période d'efficacité qui chevauche une autre",
  code: 'efficacite_chevauchement',
};

interface Monde {
  admin: Acteur;
  chef: Acteur;
  bob: Acteur;
  /** Ressource affectée seulement à un projet de l'administrateur. */
  dan: Acteur;
}

async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const dan = await creerActeur(ctx, 'dan@example.test', 'ressource', true);
  const sien = await creerProjet(ctx, admin, { chef_id: chef.id });
  const autre = await creerProjet(ctx, admin, { chef_id: admin.id });
  await affecter(ctx, sien.id, bob.id);
  await affecter(ctx, sien.id, chef.id);
  await affecter(ctx, autre.id, dan.id);
  return { admin, chef, bob, dan };
}

async function historique(ctx: TestCtx) {
  const { rows } = await ctx.pool.query<{ operation: string; projet_id: number | null }>(
    `SELECT operation, projet_id FROM historique WHERE entite = 'efficacite' ORDER BY id`,
  );
  return rows;
}

describe('efficacités d’une ressource (SPEC §5.6, D-446, EFA-n)', () => {
  const ctx = useTestApp(() => '2027-01-04');

  it('EFA-1 : POST puis GET ; historique de création, entité efficacite, sans projet', async () => {
    const m = await monde(ctx);
    const r = await appel(ctx, m.admin).post(url(m.bob.id), { debut: '2027-01-01', valeur: 0.5 });
    expect(r.statusCode, r.body).toBe(201);
    const e = corps(r) as Corps & { id: number };
    expect(e).toEqual({
      id: e.id,
      utilisateur_id: m.bob.id,
      debut: '2027-01-01',
      fin: null,
      valeur: 0.5,
    });
    const g = await appel(ctx, m.admin).get(url(m.bob.id));
    expect(g.statusCode).toBe(200);
    expect(g.json()).toEqual([e]);
    expect(await historique(ctx)).toEqual([{ operation: 'creation', projet_id: null }]);
  });

  it('EFA-2 : PATCH valeur 0,8 puis DELETE ; GET vide ; historique', async () => {
    const m = await monde(ctx);
    const e = corps(
      await appel(ctx, m.admin).post(url(m.bob.id), { debut: '2027-01-01', valeur: 0.5 }),
    ) as { id: number };
    const p = await appel(ctx, m.admin).patch(urlUne(e.id), { valeur: 0.8 });
    expect(p.statusCode, p.body).toBe(200);
    expect((corps(p) as Corps).valeur).toBe(0.8);
    const d = await appel(ctx, m.admin).delete(urlUne(e.id));
    expect(d.statusCode).toBe(204);
    expect((await appel(ctx, m.admin).get(url(m.bob.id))).json()).toEqual([]);
    expect((await historique(ctx)).map((h) => h.operation)).toEqual([
      'creation',
      'modification',
      'suppression',
    ]);
  });

  it('EFA-3 : refus de validation (400), 422 et 409 ; base inchangée', async () => {
    const m = await monde(ctx);
    await appel(ctx, m.admin).post(url(m.bob.id), {
      debut: '2027-01-01',
      fin: '2027-01-31',
      valeur: 0.5,
    });
    const poster =
      (c: Corps, qui = m.bob.id) =>
      () =>
        appel(ctx, m.admin).post(url(qui), c);
    for (const valeur of [0, 10.01, 0.123]) {
      await refus(ctx, poster({ debut: '2027-03-01', valeur }), 400, INVALIDE, `valeur ${valeur}`);
    }
    await refus(ctx, poster({ debut: '2027-03-01', valeur: 1, x: 1 }), 400, INVALIDE, 'clé');
    await refus(ctx, poster({ valeur: 1 }), 400, INVALIDE, 'debut absent');
    await refus(
      ctx,
      poster({ debut: '2027-03-01', valeur: 1 }, m.admin.id),
      422,
      NON_RESSOURCE,
      'non ressource',
    );
    await refus(
      ctx,
      poster({ debut: '2027-03-10', fin: '2027-03-01', valeur: 1 }),
      422,
      FIN_AVANT_DEBUT,
      'fin avant début',
    );
    await refus(
      ctx,
      poster({ debut: '2027-01-31', valeur: 1 }),
      409,
      CHEVAUCHEMENT,
      'chevauchement',
    );
  });

  it('EFA-4-r1 : droits et 404 ; refus sans effet', async () => {
    const m = await monde(ctx);
    const c = { debut: '2027-01-01', valeur: 0.5 };
    await refus(ctx, () => appel(ctx).post(url(m.bob.id), c), 401, undefined, 'sans session');
    for (const role of ['ressource', 'leader_metier', 'controleur_gestion']) {
      const qui = await creerActeur(ctx, `${role}@example.test`, role as Role);
      await refus(ctx, () => appel(ctx, qui).post(url(m.bob.id), c), 403, INTERDIT, role);
      // D-513 : le contrôleur de gestion lit, sans écrire.
      if (role === 'controleur_gestion') {
        expect((await appel(ctx, qui).get(url(m.bob.id))).statusCode).toBe(200);
        continue;
      }
      await refus(ctx, () => appel(ctx, qui).get(url(m.bob.id)), 403, INTERDIT, `${role} GET`);
    }
    const r = await appel(ctx, m.chef).post(url(m.bob.id), c);
    expect(r.statusCode, r.body).toBe(201);
    await refus(ctx, () => appel(ctx, m.chef).post(url(m.dan.id), c), 403, INTERDIT, 'hors portée');
    await refus(ctx, () => appel(ctx, m.chef).post(url(m.chef.id), c), 403, INTERDIT, 'la sienne');
    await refus(ctx, () => appel(ctx, m.admin).post(url(999999), c), 404, {
      erreur: 'Utilisateur introuvable',
    });
    await refus(ctx, () => appel(ctx, m.admin).patch(urlUne(999999), { valeur: 1 }), 404, {
      erreur: 'Efficacité introuvable',
    });
  });
});

describe('efficacités, compléments @securite (D-446, EFA-5, EFA-6)', () => {
  const ctx = useTestApp(() => '2027-01-04');

  it('EFA-5 : chef : PATCH et DELETE hors portée et sur sa propre période → 403 ; « abc » et supprimé → 404', async () => {
    const m = await monde(ctx);
    const deDan = corps(
      await appel(ctx, m.admin).post(url(m.dan.id), { debut: '2027-01-01', valeur: 0.5 }),
    ) as { id: number };
    const duChef = corps(
      await appel(ctx, m.admin).post(url(m.chef.id), { debut: '2027-01-01', valeur: 0.5 }),
    ) as { id: number };
    for (const e of [deDan, duChef]) {
      await refus(ctx, () => appel(ctx, m.chef).patch(urlUne(e.id), { valeur: 1 }), 403, INTERDIT);
      await refus(ctx, () => appel(ctx, m.chef).delete(urlUne(e.id)), 403, INTERDIT);
    }
    await refus(ctx, () => appel(ctx, m.admin).patch(urlUne('abc'), { valeur: 1 }), 404, {
      erreur: 'Efficacité introuvable',
    });
    await ctx.pool.query(
      'UPDATE utilisateur SET supprime_le = now(), login = NULL, email = NULL, mot_de_passe_hash = NULL, actif = false WHERE id = $1',
      [m.bob.id],
    );
    const introuvable = { erreur: 'Utilisateur introuvable' };
    await refus(ctx, () => appel(ctx, m.admin).get(url(m.bob.id)), 404, introuvable);
    await refus(
      ctx,
      () => appel(ctx, m.admin).post(url(m.bob.id), { debut: '2027-01-01', valeur: 1 }),
      404,
      introuvable,
    );
  });

  it('EFA-6 : debut 1999-12-31 ou 0000-01-01, fin 2100-01-01 → 400, base inchangée', async () => {
    const m = await monde(ctx);
    for (const c of [
      { debut: '1999-12-31', valeur: 1 },
      { debut: '0000-01-01', valeur: 1 },
      { debut: '2027-01-01', fin: '2100-01-01', valeur: 1 },
    ]) {
      await refus(ctx, () => appel(ctx, m.admin).post(url(m.bob.id), c), 400, INVALIDE, c.debut);
    }
  });
});
