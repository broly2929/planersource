import { describe, expect, it } from 'vitest';
import { refusSansEffet, useTestApp } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import {
  creerActivite,
  creerAssignation,
  creerDependance,
  creerJalon,
  planning,
  url,
  type Objet,
} from './lot1-t2-helpers.js';

// Lot parent-atomique (D-525) : SPEC §6 « Saisie des activités » point 1, « Un seul enregistrement ». PAA-1 à PAA-3.

const TABLES = ['element', 'activite', 'jalon', 'dependance', 'historique'];

describe('parent et champs en un seul enregistrement (D-525)', () => {
  const ctx = useTestApp(() => '2027-01-04');

  /** 1 A (A1, X étalée après B, avant JB, J) ; 2 B (B1) ; JB ; C close ; D (assignée). Autre projet : Z. */
  async function monde() {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const p = (await creerProjet(ctx, admin, { date_debut: '2027-01-04' })) as Objet;
    const autre = (await creerProjet(ctx, admin, { date_debut: '2027-01-04' })) as Objet;
    await affecter(ctx, p.id, alice.id);
    const creer = (nom: string, champs: Corps = {}) =>
      creerActivite(ctx, admin, p.id, { nom, ...champs });
    const a = await creer('A');
    const a1 = await creer('A1', { parent_id: a.id });
    const b = await creer('B');
    const b1 = await creer('B1', { parent_id: b.id });
    const jb = await creerJalon(ctx, admin, p.id, {
      nom: 'JB',
      type: 'fixe',
      date_validee: '2027-02-26',
    });
    const x = await creer('X', {
      parent_id: a.id,
      mode: 'ETAL',
      borne_apres_id: b.id,
      borne_avant_id: jb.id,
    });
    const j = await creerJalon(ctx, admin, p.id, { nom: 'J', parent_id: a.id });
    const c = await creer('C');
    const cloture = await appel(ctx, admin).patch(url.activite(c.id), { close: true });
    expect(cloture.statusCode, cloture.body).toBe(200);
    const d = await creer('D');
    await creerAssignation(ctx, admin, d.id, alice.id, { charge_assignee: 1 });
    const z = await creerActivite(ctx, admin, autre.id, { nom: 'Z' });
    return { admin, alice, p, a, a1, b, b1, jb, x, j, c, d, z };
  }
  const lire = async (qui: Acteur, projetId: number, id: number) =>
    (await planning(ctx, qui, projetId)).find((l) => l.id === id)!;
  const jalon = (id: number) => `/api/jalons/${id}`;

  it('PAA-1 : activité et jalon : parent et champs en un envoi ; parent égal ou absent : rang gardé', async () => {
    const m = await monde();
    const api = appel(ctx, m.admin);
    let r = await api.patch(url.activite(m.a1.id), { parent_id: m.b.id, nom: 'A1 bis' });
    expect(r.statusCode, r.body).toBe(200);
    expect(corps(r)).toMatchObject({ id: m.a1.id, parent_id: m.b.id, nom: 'A1 bis' });
    expect(await lire(m.admin, m.p.id, m.a1.id)).toMatchObject({
      parent_id: m.b.id,
      nom: 'A1 bis',
      rang: 2,
      wbs: '2.2',
    });
    expect(await lire(m.admin, m.p.id, m.x.id)).toMatchObject({ rang: 1, wbs: '1.1' });

    r = await api.patch(jalon(m.j.id), { parent_id: null, nom: 'J bis' });
    expect(r.statusCode, r.body).toBe(200);
    expect(corps(r)).toMatchObject({ parent_id: null, nom: 'J bis' });
    expect(await lire(m.admin, m.p.id, m.j.id)).toMatchObject({ parent_id: null, rang: 6 });

    // B1, premier de B : parent égal, puis absent, il garde sa place
    for (const corpsEnvoye of [{ parent_id: m.b.id, nom: 'B1 bis' }, { nom: 'B1 ter' }]) {
      r = await api.patch(url.activite(m.b1.id), corpsEnvoye);
      expect(r.statusCode, r.body).toBe(200);
      expect(await lire(m.admin, m.p.id, m.b1.id)).toMatchObject({ ...corpsEnvoye, rang: 1 });
    }
  });

  it('PAA-2 : activité étalée : borne remplacée avec le parent', async () => {
    const m = await monde();
    const api = appel(ctx, m.admin);
    // B, borne « Après » de X, deviendrait son ancêtre ; A1 n'est pas une activité de la branche de X
    for (const envoi of [
      { parent_id: m.b.id },
      { parent_id: m.b.id, nom: 'X bis' },
      { parent_id: m.b.id, borne_avant_id: m.a1.id },
      { parent_id: m.b1.id, borne_apres_id: m.b1.id },
    ]) {
      await refusSansEffet(ctx, TABLES, 422, async () => {
        const r = await api.patch(url.activite(m.x.id), envoi);
        expect(corps(r)).toMatchObject({ code: 'borne_invalide' });
        return r;
      });
    }
    const r = await api.patch(url.activite(m.x.id), {
      parent_id: m.b.id,
      mode: 'ETAL',
      borne_apres_id: m.a1.id,
      borne_avant_id: m.jb.id,
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(corps(r)).toMatchObject({
      parent_id: m.b.id,
      mode: 'ETAL',
      borne_apres_id: m.a1.id,
      borne_avant_id: m.jb.id,
    });
    // l'inverse : retour sous A, borne « Après » de nouveau sur B
    const retour = await api.patch(url.activite(m.x.id), {
      parent_id: m.a.id,
      borne_apres_id: m.b.id,
    });
    expect(retour.statusCode, retour.body).toBe(200);
  });

  it('PAA-3 : tout refus laisse la base inchangée', async () => {
    const m = await monde();
    const api = appel(ctx, m.admin);
    const refus = async (
      statut: number,
      id: number,
      envoi: Corps,
      code?: string,
      qui: Acteur = m.admin,
    ) =>
      refusSansEffet(
        ctx,
        TABLES,
        statut,
        async () => {
          const r = await appel(ctx, qui).patch(url.activite(id), envoi);
          if (code) expect(corps(r), JSON.stringify(envoi)).toMatchObject({ code });
          return r;
        },
        JSON.stringify(envoi),
      );
    // parent permis, champs refusés : le déplacement n'est pas gardé
    await refus(422, m.a1.id, {
      parent_id: m.b.id,
      debut_valide: '2027-02-10',
      fin_valide: '2027-02-01',
    });
    await refus(422, m.a1.id, { parent_id: m.d.id }, 'parent_assigne');
    await refus(422, m.a1.id, { parent_id: m.c.id }, 'parent_clos');
    for (const parent_id of [m.a1.id, m.z.id, m.jb.id, 2_000_000_000]) {
      await refus(422, m.a1.id, { parent_id });
    }
    await refus(422, m.b.id, { parent_id: m.b1.id });
    for (const parent_id of ['1', 0, 1.5]) await refus(400, m.a1.id, { parent_id });
    await refus(400, m.a1.id, { parent_id: m.b.id, rang: 1 });
    await refus(404, m.a1.id, { parent_id: m.b.id }, undefined, m.alice);
    // A1 précède B : elle ne peut pas passer sous B
    await creerDependance(ctx, m.admin, m.p.id, m.a1.id, m.b.id);
    await refus(422, m.a1.id, { parent_id: m.b.id, nom: 'Non' }, 'dependance_hierarchie');
    // A1 précède B, qui précède K : sous K, A1 devrait finir avant K et la composer (boucle)
    const k = await creerActivite(ctx, m.admin, m.p.id, { nom: 'K' });
    await creerDependance(ctx, m.admin, m.p.id, m.b.id, k.id);
    await refus(422, m.a1.id, { parent_id: k.id, nom: 'Non' });
    await refusSansEffet(ctx, TABLES, 422, () =>
      api.patch(jalon(m.j.id), { parent_id: m.c.id, nom: 'Non' }),
    );
  });
});
