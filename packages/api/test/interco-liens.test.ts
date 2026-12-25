// Lots interco-3 et interco-4 (D-535, D-536) : ICO-11 à ICO-14, ICO-16. SPEC §14 points 3, 5 et 6 : jalon distant comme
// prédécesseur, projet distant à la place du détail.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, creerActeur, type Acteur, type Corps } from './lot1-helpers.js';
import {
  creerActivite,
  creerAssignation,
  creerJalon,
  creerMonde,
  url,
  type Monde,
} from './lot1-t2-helpers.js';
import { calculer, travail } from './lot2a-helpers.js';
import { CONTROLEUR, refus } from './interco-helpers.js';

const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;

interface Lien extends Corps {
  id: number;
  element_id: number;
  drapeaux: string[];
}
interface Gantt {
  elements: (Corps & { id: number })[];
  liens_distants: Lien[];
}

const projet = (id: number, champs: Corps = {}): Corps => ({
  id,
  code: `D${id}`,
  nom: `Distant ${id}`,
  parent_id: null,
  debut: null,
  fin: null,
  clos: false,
  charge: 0,
  reel: 0,
  reste: 0,
  jalons: [],
  ...champs,
});
const livraison = (date: string | null) => [
  projet(1, { jalons: [{ id: 7, nom: 'Livraison', date }] }),
];

describe('Liens distants (SPEC §14 points 5 et 6)', () => {
  const ctx = useTestApp(() => j(4));

  const instance = async (projets: Corps[], nom = 'Site A'): Promise<number> => {
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO instance_distante (nom, adresse, jeton_chiffre, copie, lue_le)
       VALUES ($1, 'https://a.example.test', 'x', $2, '2027-01-04T02:00:00Z') RETURNING id`,
      [nom, JSON.stringify({ version: 1, instance: null, lu_le: '2027-01-04T02:00:00Z', projets })],
    );
    return rows[0]!.id;
  };
  const relue = (id: number, projets: Corps[]) =>
    ctx.pool.query(
      `UPDATE instance_distante SET copie = jsonb_set(copie, '{projets}', $2) WHERE id = $1`,
      [id, JSON.stringify(projets)],
    );
  const lier = async (qui: Acteur, elementId: number, corps: Corps): Promise<Lien> => {
    const r = await appel(ctx, qui).post(`/api/elements/${elementId}/liens-distants`, corps);
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as Lien;
  };
  const gantt = async (m: Monde, id: number = m.projet.id): Promise<Gantt> => {
    const r = await appel(ctx, m.admin).get(`/api/projets/${id}/gantt`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as Gantt;
  };
  const calcul = async (m: Monde): Promise<Gantt> => {
    const r = await calculer(ctx, m.admin, { d0: j(4) });
    expect(r.statusCode, r.body).toBe(200);
    return gantt(m);
  };
  const debut = (g: Gantt, id: number) => {
    const e = g.elements.find((x) => x.id === id)!;
    return e.type === 'jalon' ? e.date_planifiee : e.debut_planifie;
  };
  const jours = async (id: number): Promise<Record<string, number>> =>
    Object.fromEntries((await travail(ctx, id)).map((l) => [l.jour, Number(l.charge)]));

  it('ICO-11 : jalon distant : l’activité part après sa date et le délai ; date absente ou jalon disparu : ignoré ; drapeau', async () => {
    const m = await creerMonde(ctx);
    const site = await instance(livraison(j(13)));
    const cible = { nature: 'jalon', instance_id: site, distant_id: 7 };
    const a = await creerActivite(ctx, m.chef, m.projet.id);
    await creerAssignation(ctx, m.chef, a.id, m.alice.id);
    const b = await creerActivite(ctx, m.chef, m.projet.id);
    await creerAssignation(ctx, m.chef, b.id, m.bob.id);
    const recette = await creerJalon(ctx, m.chef, m.projet.id);
    const regul = await creerActivite(ctx, m.chef, m.projet.id, {
      mode: 'REGUL',
      debut_valide: j(5),
      fin_valide: j(8),
    });
    expect(debut(await calcul(m), a.id)).toBe(j(4));

    const lien = await lier(m.chef, a.id, cible);
    expect(lien).toEqual({ id: lien.id, element_id: a.id, ...cible, delai: 0 });
    await lier(m.chef, b.id, { ...cible, delai: 2 });
    await lier(m.chef, recette.id, cible);
    const viole = await lier(m.chef, regul.id, cible);
    let g = await calcul(m);
    // §5.3 : FD, jour ouvré suivant la fin de P, décalé du délai ; jalon flottant : le jour même
    expect([debut(g, a.id), debut(g, b.id), debut(g, recette.id)]).toEqual([j(14), j(18), j(13)]);
    expect(g.liens_distants.filter((l) => l.drapeaux.length > 0)).toMatchObject([
      { id: viole.id, drapeaux: ['dependance_non_respectee'] },
    ]);
    expect(g.elements.find((e) => e.id === regul.id)!.drapeaux).toContain(
      'dependance_non_respectee',
    );
    expect(g.liens_distants[0]).toEqual({
      id: lien.id,
      element_id: a.id,
      ...cible,
      instance: 'Site A',
      delai: 0,
      drapeaux: [],
      code: 'D1',
      nom: 'Livraison',
      date: j(13),
      lue_le: '2027-01-04T02:00:00.000Z',
      debut: null,
      fin: null,
      reel: null,
      reste: null,
    });

    const seuls = await appel(ctx, m.admin).get(`/api/projets/${m.projet.id}/liens-distants`);
    expect(seuls.json()).toEqual({ liens_distants: g.liens_distants });

    // copie relue : la date compte au calcul suivant ; un jalon présent deux fois ne bloque rien
    await relue(site, [...livraison(j(20)), ...livraison(j(20))]);
    expect(debut(await gantt(m), a.id)).toBe(j(14));
    g = await calcul(m);
    expect(g.liens_distants).toHaveLength(4);
    expect(debut(g, a.id)).toBe(j(21));

    for (const projets of [livraison(null), []]) {
      await relue(site, projets);
      g = await calcul(m);
      expect(debut(g, a.id)).toBe(j(4));
      expect(g.liens_distants.map((l) => [l.date, l.drapeaux])).toEqual(
        Array.from({ length: 4 }, () => [null, []]),
      );
    }
    expect(g.liens_distants[0]).toMatchObject({ code: null, nom: null, instance: 'Site A' });
  });

  it('ICO-12 : liens distants : refus, base inchangée ; instance utilisée non supprimable ; historique ; le lien suit son élément', async () => {
    const m = await creerMonde(ctx);
    const controleur = await creerActeur(ctx, 'ctg@example.test', CONTROLEUR);
    const site = await instance(livraison(j(13)));
    const cible = { nature: 'jalon', instance_id: site, distant_id: 7 };
    const a = await creerActivite(ctx, m.chef, m.projet.id);
    const lien = await lier(m.chef, a.id, cible);
    const adresse = `/api/elements/${a.id}/liens-distants`;
    const autre = { ...cible, distant_id: 8 };
    const essais: [number, Acteur | undefined][] = [
      [401, undefined],
      [404, m.alice],
      [403, m.autreChef],
      [403, controleur],
    ];
    for (const [statut, qui] of essais) {
      await refus(ctx, statut, () => appel(ctx, qui).post(adresse, autre), undefined, qui?.email);
      await refus(ctx, statut, () => appel(ctx, qui).delete(`/api/liens-distants/${lien.id}`));
    }
    const lecture = `/api/projets/${m.projet.id}/liens-distants`;
    expect((await appel(ctx).get(lecture)).statusCode).toBe(401);
    expect((await appel(ctx, m.alice).get(lecture)).statusCode).toBe(404);
    expect((await appel(ctx, controleur).get(lecture)).statusCode).toBe(200);
    const chef = appel(ctx, m.chef);
    for (const id of ['999999', 'abc']) {
      await refus(ctx, 404, () => chef.post(`/api/elements/${id}/liens-distants`, cible));
      await refus(ctx, 404, () => chef.delete(`/api/liens-distants/${id}`));
    }
    for (const c of [
      { nature: 'activite' },
      { instance_id: 0 },
      { distant_id: '7' },
      { delai: 1.5 },
      { delai: 3651 },
      { delai: -3651 },
      { drapeaux: [] },
      { nature: 'projet', delai: 1 },
    ]) {
      await refus(ctx, 400, () => chef.post(adresse, { ...cible, ...c }), {}, JSON.stringify(c));
    }
    await refus(ctx, 422, () => chef.post(adresse, autre), { code: 'distant_inconnu' });
    await refus(ctx, 422, () => chef.post(adresse, { ...cible, instance_id: site + 1 }), {
      code: 'distant_inconnu',
    });
    await refus(ctx, 409, () => chef.post(adresse, { ...cible, delai: 3 }));
    const admin = appel(ctx, m.admin);
    await refus(ctx, 409, () => admin.delete(`/api/instances-distantes/${site}`), {
      code: 'instance_utilisee',
    });
    expect((await admin.get('/api/instances-distantes')).json()).toMatchObject([{ liens: 1 }]);

    const traces = async () =>
      (
        await ctx.pool.query<{ operation: string; projet_id: number }>(
          `SELECT operation, projet_id FROM historique WHERE entite = 'lien_distant' ORDER BY id`,
        )
      ).rows;
    const creation = { operation: 'creation', projet_id: m.projet.id };
    const suppression = { operation: 'suppression', projet_id: m.projet.id };
    expect(await traces()).toEqual([creation]);
    expect((await chef.delete(`/api/liens-distants/${lien.id}`)).statusCode).toBe(204);
    expect(await traces()).toEqual([creation, suppression]);
    await lier(m.chef, a.id, cible);
    expect((await chef.delete(url.activite(a.id))).statusCode).toBe(204);
    expect(await traces()).toEqual([creation, suppression, creation, suppression]);

    // déplacée vers un autre projet : le lien suit
    const b = await creerActivite(ctx, m.admin, m.projet.id);
    await lier(m.admin, b.id, cible);
    const deplacement = await admin.post(url.deplacer(b.id), {
      parent_id: null,
      projet_id: m.autre.id,
    });
    expect(deplacement.statusCode, deplacement.body).toBe(200);
    expect((await gantt(m)).liens_distants).toEqual([]);
    expect((await gantt(m, m.autre.id)).liens_distants).toHaveLength(1);
    expect((await admin.delete(url.activite(b.id))).statusCode).toBe(204);
    expect((await admin.delete(`/api/instances-distantes/${site}`)).statusCode).toBe(204);
  });

  const equipe = async (m: Monde, projetId = m.projet.id) => {
    const x = await creerActivite(ctx, m.admin, projetId, {
      nom: 'X',
      mode: 'EQUIPE',
      charge_commune: 6,
    });
    return x;
  };

  it('ICO-13 : projet distant : réel + reste, sous-projets compris, déduits de la charge commune ; plancher 0 ; sans effet hors « Charge d’équipe »', async () => {
    const m = await creerMonde(ctx);
    const arbre = [
      projet(1, { reel: 1, reste: 0.5, debut: j(11), fin: j(15) }),
      projet(2, { parent_id: 1, reste: 1 }),
      projet(3, { parent_id: 2, reel: 0.5 }),
      projet(4, { reste: 50 }),
    ];
    const site = await instance(arbre);
    const x = await equipe(m);
    const xa = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 0 });
    await calcul(m);
    expect(Object.keys(await jours(xa.id))).toHaveLength(6);

    // 6 − (1 + 0,5 + 1 + 0,5) = 3
    await lier(m.chef, x.id, { nature: 'projet', instance_id: site, distant_id: 1 });
    let g = await calcul(m);
    expect(await jours(xa.id)).toEqual({ [j(4)]: 1, [j(5)]: 1, [j(6)]: 1 });
    expect(g.liens_distants).toMatchObject([
      { nature: 'projet', code: 'D1', nom: 'Distant 1', date: null, reel: 1.5, reste: 1.5 },
    ]);
    expect(g.liens_distants[0]).toMatchObject({ debut: j(11), fin: j(15) });
    expect(debut(g, x.id)).toBe(j(4));

    // avec un détail local de 2 j (enveloppe) : 6 − 3 − 2 = 1
    const a = await creerActivite(ctx, m.admin, m.projet.id, { parent_id: x.id });
    const aa = await creerAssignation(ctx, m.admin, a.id, m.bob.id, { charge_assignee: 2 });
    g = await calcul(m);
    expect(g.elements.find((e) => e.id === x.id)!.enveloppe).toMatchObject({
      reste_a_detailler: 1,
      depassement: 0,
    });
    expect(Object.values(await jours(xa.id))).toEqual([1]);
    expect((await appel(ctx, m.admin).delete(url.assignation(aa.id))).statusCode).toBe(204);
    expect((await appel(ctx, m.admin).delete(url.activite(a.id))).statusCode).toBe(204);

    // charge distante au-delà de la charge commune, et parenté en boucle dans la copie
    await relue(site, [
      projet(1, { parent_id: 2, reste: 9 }),
      projet(2, { parent_id: 1, reste: 1 }),
    ]);
    g = await calcul(m);
    expect(await jours(xa.id)).toEqual({});
    expect(g.liens_distants).toMatchObject([{ reste: 10 }]);

    // projet disparu de la copie, puis autre mode : rien n'est déduit
    await relue(site, []);
    await calcul(m);
    expect(Object.keys(await jours(xa.id))).toHaveLength(6);
    await relue(site, arbre);
    const mode = await appel(ctx, m.admin).patch(url.activite(x.id), { mode: 'ASAP' });
    expect(mode.statusCode, mode.body).toBe(200);
    const charge = await appel(ctx, m.admin).patch(url.assignation(xa.id), { reste_a_faire: 4 });
    expect(charge.statusCode, charge.body).toBe(200);
    g = await calcul(m);
    expect(Object.keys(await jours(xa.id))).toHaveLength(4);
    expect(g.liens_distants).toHaveLength(1);
  });

  it('ICO-14 : projet distant : mode incompatible, second lien, projet déjà relié : refus, base inchangée', async () => {
    const m = await creerMonde(ctx);
    const site = await instance([projet(1), projet(2)]);
    const x = await equipe(m);
    const y = await equipe(m, m.autre.id);
    const a = await creerActivite(ctx, m.admin, m.projet.id);
    const jalon = await creerJalon(ctx, m.admin, m.projet.id);
    const cible = { nature: 'projet', instance_id: site, distant_id: 1 };
    const poster = (id: number, corps: Corps) => () =>
      appel(ctx, m.admin).post(`/api/elements/${id}/liens-distants`, corps);
    await refus(ctx, 422, poster(a.id, cible), { code: 'mode_incompatible' });
    await refus(ctx, 422, poster(jalon.id, cible), { code: 'mode_incompatible' });
    await refus(ctx, 422, poster(x.id, { ...cible, distant_id: 9 }), { code: 'distant_inconnu' });
    await lier(m.admin, x.id, cible);
    await refus(ctx, 409, poster(x.id, { ...cible, distant_id: 2 }));
    await refus(ctx, 409, poster(y.id, cible));
    await lier(m.admin, y.id, { ...cible, distant_id: 2 });
  });

  it('ICO-16 : modèle refusé ; lien non copié avec un projet ; suppression du projet historisée', async () => {
    const m = await creerMonde(ctx);
    const site = await instance(livraison(j(13)));
    const cible = { nature: 'jalon', instance_id: site, distant_id: 7 };
    const admin = appel(ctx, m.admin);
    const a = await creerActivite(ctx, m.admin, m.projet.id);
    await lier(m.admin, a.id, cible);
    const copie = async (corps: Corps) => {
      const r = await admin.post(`/api/projets/${m.projet.id}/copie`, corps);
      expect(r.statusCode, r.body).toBe(201);
      return (r.json() as { id: number }).id;
    };
    const jumeau = await copie({ nom: 'Copie', code: 'COP', date_debut: j(4) });
    expect((await gantt(m, jumeau)).liens_distants).toEqual([]);

    await ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [jumeau]);
    const [dedans] = (await gantt(m, jumeau)).elements;
    await refus(ctx, 422, () => admin.post(`/api/elements/${dedans!.id}/liens-distants`, cible), {
      code: 'projet_modele',
    });

    expect((await admin.delete(`/api/projets/${m.projet.id}`)).statusCode).toBe(204);
    const { rows } = await ctx.pool.query(
      `SELECT operation, projet_id FROM historique WHERE entite = 'lien_distant' ORDER BY id`,
    );
    expect(rows).toEqual([
      { operation: 'creation', projet_id: m.projet.id },
      { operation: 'suppression', projet_id: m.projet.id },
    ]);
    expect((await admin.delete(`/api/instances-distantes/${site}`)).statusCode).toBe(204);
  });
});
