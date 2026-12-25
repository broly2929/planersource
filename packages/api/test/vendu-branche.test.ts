// Lot vendu-branche (D-523) : une activité vendue peut être détaillée (SPEC §3 « Vente d'une activité détaillée »),
// VSA-1 à VSA-7. Valeurs recopiées du point 5.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation, url, type Objet } from './lot1-t2-helpers.js';
import { calculer } from './lot2a-helpers.js';
import { element, lireGantt, lirePlanning, refuse } from './lot6c-helpers.js';
import { enregistrer } from './arretes-helpers.js';
import { LEADER } from './droits-helpers.js';

const horloge = { jour: '2027-01-04' };

describe('Vente d’une activité détaillée (D-523)', () => {
  const ctx = useTestApp(() => horloge.jour);

  async function monde() {
    horloge.jour = '2027-01-04';
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const p = (await creerProjet(ctx, admin, { date_debut: '2027-01-04' })) as Objet;
    await affecter(ctx, p.id, alice.id);
    const creer = async (nom: string, champs: Corps, charge?: number): Promise<Objet> => {
      const a = await creerActivite(ctx, admin, p.id, { nom, ...champs });
      if (charge !== undefined) {
        await creerAssignation(ctx, admin, a.id, alice.id, { charge_assignee: charge });
      }
      return a;
    };
    const v = await creer('V', { charge_vendue: 30 });
    const a = await creer('A', { parent_id: v.id }, 4);
    const b = await creer('B', { parent_id: v.id }, 20);
    const g = await creer('G', { parent_id: v.id });
    const g1 = await creer('G1', { parent_id: g.id }, 2);
    const l = await creer('L', { charge_vendue: 5 }, 2);
    const h = await creer('H', {});
    const h1 = await creer('H1', { parent_id: h.id, charge_vendue: 3 }, 1);
    return { admin, alice, p, v, a, b, g, g1, l, h, h1 };
  }
  const calcul = async (qui: Acteur): Promise<void> => {
    const r = await calculer(ctx, qui, {});
    expect(r.statusCode, r.body).toBe(200);
  };
  const vendu = (e: Corps) => [e.charge_vendue, e.marge, e.vendu_des_enfants];
  const vente = (e: Corps | undefined) => e?.vente_branche;

  it('VSA-1 : vendu et marge du Gantt, du planning et de la liste ; totaux', async () => {
    const m = await monde();
    const g = await lireGantt(ctx, m.admin, m.p.id);
    const p = await lirePlanning(ctx, m.admin, m.p.id);
    const l = (await appel(ctx, m.admin).get(url.activites(m.p.id))).json() as Objet[];
    for (const lu of [g.elements, p, l]) {
      expect(vendu(element(lu, m.v.id))).toEqual([30, 4, undefined]);
      for (const e of [m.a, m.b, m.g, m.g1]) {
        expect(vendu(element(lu, e.id))).toEqual([null, null, undefined]);
      }
      expect(vendu(element(lu, m.l.id))).toEqual([5, 3, undefined]);
      expect(vendu(element(lu, m.h.id))).toEqual([3, 2, true]);
      expect(vendu(element(lu, m.h1.id))).toEqual([3, 2, undefined]);
    }
    expect(g.projet.totaux).toMatchObject({ charge_vendue: 38, marge: 9, charge_assignee: 29 });
  });

  it('VSA-2 : une seule vente par branche, base inchangée', async () => {
    const m = await monde();
    const admin = appel(ctx, m.admin);
    const non = (envoyer: Parameters<typeof refuse>[1]) =>
      refuse(ctx, envoyer, 422, 'vendu_branche');
    await non(() => admin.patch(url.activite(m.a.id), { charge_vendue: 1 }));
    await non(() => admin.patch(url.activite(m.g1.id), { charge_vendue: 0 }));
    await non(() => admin.patch(url.activite(m.h.id), { charge_vendue: 1 }));
    await non(() =>
      admin.post(url.activites(m.p.id), { nom: 'X', parent_id: m.g.id, charge_vendue: 1 }),
    );
    await non(() => admin.post(url.deplacer(m.l.id), { parent_id: m.v.id }));
    await non(() => admin.post(url.deplacer(m.h.id), { parent_id: m.v.id }));
    await non(() => admin.post(url.deplacer(m.h.id), { parent_id: m.g.id }));
  });

  it('VSA-3 : jalon et activité non vendue sous V, A sortie puis vendue', async () => {
    const m = await monde();
    const admin = appel(ctx, m.admin);
    const jalon = await admin.post(url.jalons(m.p.id), { nom: 'J', parent_id: m.v.id });
    expect(jalon.statusCode, jalon.body).toBe(201);
    await creerActivite(ctx, m.admin, m.p.id, { nom: 'N', parent_id: m.v.id });
    const sortie = await admin.post(url.deplacer(m.a.id), { parent_id: null });
    expect(sortie.statusCode, sortie.body).toBe(200);
    const vendue = await admin.patch(url.activite(m.a.id), { charge_vendue: 1 });
    expect(vendue.statusCode, vendue.body).toBe(200);
    expect(vendu(corps(vendue))).toEqual([1, -3, undefined]);
    const g = await lireGantt(ctx, m.admin, m.p.id);
    expect(vendu(element(g.elements, m.v.id))).toEqual([30, 8, undefined]);
  });

  it('VSA-4 : Pilotage de février 2027 : la vente de V comptée une fois, sur toute sa branche', async () => {
    const m = await monde();
    await calcul(m.admin);
    const r = await appel(ctx, m.admin).get('/api/charge?debut=2027-02&fin=2027-02&mesures=oui');
    expect(r.statusCode, r.body).toBe(200);
    const lues = (r.json() as { activites: Corps[] }).activites;
    const lue = (o: Objet) => lues.find((x) => x.element_id === o.id);
    expect(lue(m.a)).toBeUndefined();
    const attendue = { element_id: m.v.id, charge_vendue: 30, terminaison: 26 };
    expect(vente(lue(m.b))).toEqual(attendue);
    expect(vente(lue(m.g1))).toEqual(attendue);
    expect(lue(m.l)).not.toHaveProperty('vente_branche');
    expect(lue(m.h1)).not.toHaveProperty('vente_branche');

    const x = await appel(ctx, m.admin).get(
      '/api/pilotage/export?debut=2027-02&fin=2027-02&affichage=cout&regroupement=projet&colonnes=mesure.vendu,mesure.ecart_terminaison',
    );
    expect(x.statusCode, x.body).toBe(200);
    const lignes = x.body
      .split('\r\n')
      .map((s) => s.split(';'))
      .filter((c) => c[2] === '')
      .map((c) => [c[1], c[3], c[4]]);
    // projet : V 30, L 5, H1 3 ; écarts 4, 3, 2
    expect(lignes).toContainEqual(['', '38', '9']);
    expect(lignes).toContainEqual(['1.2 B', '', '']);
    expect(lignes).toContainEqual(['1.3.1 G1', '', '']);
    expect(lignes).toContainEqual(['2 L', '5', '3']);
  });

  it('VSA-5 : bilan au 28/02/2027, lu et exporté', async () => {
    const m = await monde();
    await calcul(m.admin);
    horloge.jour = '2027-02-28';
    const { id } = await enregistrer(ctx, m.admin, 'Fin février', '2027-02-28');
    const r = await appel(ctx, m.admin).get(`/api/arretes/${id}?debut=2027-02&fin=2027-02`);
    expect(r.statusCode, r.body).toBe(200);
    const lues = (r.json() as { activites: Corps[] }).activites;
    const attendue = { element_id: m.v.id, charge_vendue: 30, terminaison: 26 };
    for (const o of [m.b, m.g1]) {
      expect(vente(lues.find((x) => x.element_id === o.id))).toEqual(attendue);
    }
    expect(lues.find((x) => x.element_id === m.l.id)).not.toHaveProperty('vente_branche');
    const x = await appel(ctx, m.admin).get(`/api/arretes/${id}/export`);
    expect(x.statusCode, x.body).toBe(200);
    const [entete, ...lignes] = x.body.split('\r\n').map((s) => s.split(';'));
    const v = entete!.findIndex((c) => c.startsWith('Vendu'));
    const parActivite = new Map(lignes.filter((c) => c[2]).map((c) => [c[2], [c[v], c[v + 1]]]));
    expect(Object.fromEntries(parActivite)).toEqual({
      '1.1 A': ['30', '4'],
      '1.2 B': ['30', '4'],
      '1.3.1 G1': ['30', '4'],
      '2 L': ['5', '3'],
      '3.1 H1': ['3', '2'],
    });
  });

  it('VSA-6 : leader métier : aucune clé de vente', async () => {
    const m = await monde();
    await calcul(m.admin);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const api = appel(ctx, leader);
    for (const adresse of [
      `/api/projets/${m.p.id}/gantt`,
      url.planning(m.p.id),
      url.activites(m.p.id),
      '/api/charge?debut=2027-01&mesures=oui',
    ]) {
      const r = await api.get(adresse);
      expect(r.statusCode, r.body).toBe(200);
      expect(r.body).not.toMatch(/charge_vendue|"marge"|vendu_des_enfants|vente_branche/);
    }
  });

  it('VSA-7-r1 : copie du projet, puis V déplacée vers un autre projet', async () => {
    const m = await monde();
    const c = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/copie`, {
      code: 'COPIE',
      nom: 'Copie',
      date_debut: '2027-01-04',
      affectations: true,
    });
    expect(c.statusCode, c.body).toBe(201);
    const copie = (await lireGantt(ctx, m.admin, corps(c).id as number)).elements;
    const parNom = (es: Corps[], nom: string) => es.find((e) => e.nom === nom)!;
    expect(vendu(parNom(copie, 'V'))).toEqual([30, 4, undefined]);
    expect(vendu(parNom(copie, 'G1'))).toEqual([null, null, undefined]);

    const q = (await creerProjet(ctx, m.admin, { code: 'Q', nom: 'Q' })) as Objet;
    const d = await appel(ctx, m.admin).post(url.deplacer(m.v.id), { projet_id: q.id });
    expect(d.statusCode, d.body).toBe(200);
    const arrivee = (await lireGantt(ctx, m.admin, q.id)).elements;
    expect(vendu(parNom(arrivee, 'V'))).toEqual([30, 4, undefined]);
    expect(vendu(parNom(arrivee, 'A'))).toEqual([null, null, undefined]);
  });
});
