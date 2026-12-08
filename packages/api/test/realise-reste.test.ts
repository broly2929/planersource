// Lot realise-reste (D-399) : mode « Réalisé / Reste », API et export (SPEC §12.7 point 41), RRS-1 à RRS-8.
// Valeurs recopiées de la SPEC §12.7 point 16 : monde ARC-1, date du jour J = 20/02/2027 en direct, arrêté du 15/02/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import {
  appel,
  BOM,
  enregistrer,
  fichier,
  mondeArretes,
  sansEffet,
  type MondeMesures,
} from './arretes-helpers.js';
import { imputer, J_DIRECT } from './mesures-helpers.js';
import { comptes, complet, INVALIDE, type Modele } from './modeles-vue-helpers.js';

type Objet = Record<string, unknown>;
interface Fines {
  mois: string[];
  lignes: Objet[];
  mesures?: Objet[];
  date_lecture?: string;
  mois_jours?: (Objet & { ressource_id: number; element_id: number; mois: string })[];
}

describe('Mode Réalisé / Reste : données et export (SPEC §12.7 point 41)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const exporter = (qui: Acteur | undefined, requete: string) =>
    appel(ctx, qui).get(`/api/pilotage/export${requete}`);
  const lire = async (qui: Acteur, requete: string): Promise<Fines> => {
    const r = await appel(ctx, qui).get(`/api/charge${requete}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as Fines;
  };
  const RR = 'affichage=realise-reste';
  const TROIS = 'debut=2027-01&fin=2027-03';

  it('RRS-1 : `realise_reste=oui` (J = 20/02/2027) : `mois_jours` exact ; sans le paramètre, aucune clé `mois_jours`', async () => {
    const m = await monde();
    const f = await lire(m.adm, '?debut=2027-01&realise_reste=oui');
    // Une entrée par paire et par mois non nul ; paires par activité puis ressource, mois croissants.
    expect(
      f.mois_jours!.map((x) => [x.element_id, x.ressource_id, x.mois, x.realise, x.reste]),
    ).toEqual([
      [m.a1.id, m.alice.id, '2027-01', 1, 0],
      [m.a1.id, m.alice.id, '2027-02', 2, 0.5],
      [m.a1.id, m.alice.id, '2027-03', 0, 1],
      [m.a2.id, m.dave.id, '2027-01', 2, 0],
      [m.a2.id, m.dave.id, '2027-03', 0, 1],
      [m.a2.id, m.dave.id, '2027-07', 0, 1],
      [m.b1.id, m.erin.id, '2027-02', 1, 0],
    ]);
    for (const x of f.mois_jours!)
      expect(Object.keys(x).sort()).toEqual([
        'element_id',
        'mois',
        'projet_id',
        'realise',
        'ressource_id',
        'reste',
      ]);
    // Les clés de `mesures=oui` accompagnent la réponse.
    expect(f.mesures).toHaveLength(3);
    expect(f.date_lecture).toBe(J_DIRECT);
    // Sans le paramètre : réponse inchangée.
    expect('mois_jours' in (await lire(m.adm, '?debut=2027-01'))).toBe(false);
    expect('mois_jours' in (await lire(m.adm, '?debut=2027-01&mesures=oui'))).toBe(false);
  });

  it('RRS-2 : `realise_reste` invalide : 400, base inchangée ; ressource 403 avant 400 ; sans session 401 ; leader métier 200', async () => {
    const m = await monde();
    for (const v of ['non', '', 'oui,oui']) {
      const r = await sansEffet(ctx, 400, () =>
        appel(ctx, m.adm).get(`/api/charge?debut=2027-01&realise_reste=${v}`),
      );
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }
    await sansEffet(ctx, 403, () =>
      appel(ctx, m.alice).get('/api/charge?debut=2027-01&realise_reste=non'),
    );
    await sansEffet(ctx, 401, () =>
      appel(ctx, undefined).get('/api/charge?debut=2027-01&realise_reste=oui'),
    );
    const leader = await lire(m.l, '?debut=2027-01&realise_reste=oui');
    expect(leader.mois_jours).toHaveLength(7);
  });

  it('RRS-3 : export en direct « Par projet », 01/2027 à 03/2027 : deux colonnes par mois, fichier de la SPEC', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 200, () =>
      exporter(m.adm, `?${TROIS}&${RR}&regroupement=projet`),
    );
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-01-2027-03.csv"',
    );
    expect(r.body.startsWith(BOM)).toBe(true);
    expect(r.body).toBe(
      fichier([
        'Projet;Activité;Ressource;01/2027 Réalisé;01/2027 Reste;02/2027 Réalisé;02/2027 Reste;03/2027 Réalisé;03/2027 Reste',
        'PT · Projet test;;;3;0;2;0,5;0;2',
        'PT · Projet test;1 Conception;;1;0;2;0,5;0;1',
        'PT · Projet test;1 Conception;Alice;1;0;2;0,5;0;1',
        'PT · Projet test;2 Réalisation;;2;0;0;0;0;1',
        'PT · Projet test;2 Réalisation;Dave;2;0;0;0;0;1',
        'Q · Projet Q;;;0;0;1;0;0;0',
        'Q · Projet Q;1 Support;;0;0;1;0;0;0',
        'Q · Projet Q;1 Support;Erin;0;0;1;0;0;0',
      ]),
    );
  });

  it('RRS-4 : « Par ressource » avec la colonne Équipe : aucune ligne « Disponible » ni « Écart »', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 200, () =>
      exporter(m.adm, `?${TROIS}&${RR}&regroupement=ressource&colonnes=ressource.equipe`),
    );
    expect(r.body).toBe(
      fichier([
        'Ressource;Projet;Activité;Équipe;01/2027 Réalisé;01/2027 Reste;02/2027 Réalisé;02/2027 Reste;03/2027 Réalisé;03/2027 Reste',
        'Alice;;;Dev;1;0;2;0,5;0;1',
        'Alice;PT · Projet test;;;1;0;2;0,5;0;1',
        'Alice;PT · Projet test;1 Conception;;1;0;2;0,5;0;1',
        'Dave;;;Dev;2;0;0;0;0;1',
        'Dave;PT · Projet test;;;2;0;0;0;0;1',
        'Dave;PT · Projet test;2 Réalisation;;2;0;0;0;0;1',
        'Erin;;;;0;0;1;0;0;0',
        'Erin;Q · Projet Q;;;0;0;1;0;0;0',
        'Erin;Q · Projet Q;1 Support;;0;0;1;0;0;0',
      ]),
    );
  });

  it('RRS-5 : réalisé + reste de chaque mois = valeur du mode Charge (12 mois, « Par projet » et « Par ressource »)', async () => {
    const m = await monde();
    for (const regroupement of ['projet', 'ressource']) {
      const rr = (await exporter(m.adm, `?debut=2027-01&${RR}&regroupement=${regroupement}`)).body
        .replace(BOM, '')
        .split('\r\n')
        .filter(Boolean)
        .map((l) => l.split(';'));
      const charge = (
        await exporter(m.adm, `?debut=2027-01&affichage=charge&regroupement=${regroupement}`)
      ).body
        .replace(BOM, '')
        .split('\r\n')
        .filter(Boolean)
        .map((l) => l.split(';'))
        // Lignes « Disponible » et « Écart » : propres au mode Charge.
        .filter((l, i) => i === 0 || (l[1] !== 'Disponible' && l[1] !== 'Écart'));
      expect(rr).toHaveLength(charge.length);
      for (let i = 1; i < rr.length; i += 1) {
        expect(rr[i]!.slice(0, 3)).toEqual(charge[i]!.slice(0, 3));
        const nombres = (v: string[]) => v.map((x) => Number(x.replace(',', '.')));
        const r = nombres(rr[i]!.slice(3));
        const c = nombres(charge[i]!.slice(3));
        expect(r).toHaveLength(24);
        expect(c).toHaveLength(12);
        for (let k = 0; k < 12; k += 1) {
          expect(
            Math.round((r[2 * k]! + r[2 * k + 1]!) * 100) / 100,
            `${regroupement} ligne ${i} mois ${k}`,
          ).toBe(c[k]);
        }
      }
    }
  });

  it('RRS-6 : bilan du 15/02/2027 exporté en `realise-reste` : valeurs figées, inchangées après une nouvelle imputation', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const requete = `?${TROIS}&${RR}&regroupement=projet&arrete=${a.id}`;
    const attendu = fichier([
      'Projet;Activité;Ressource;01/2027 Réalisé;01/2027 Reste;02/2027 Réalisé;02/2027 Reste;03/2027 Réalisé;03/2027 Reste',
      'PT · Projet test;;;3;0;1;1,5;0;2',
      'PT · Projet test;1 Conception;;1;0;1;1,5;0;1',
      'PT · Projet test;1 Conception;Alice;1;0;1;1,5;0;1',
      'PT · Projet test;2 Réalisation;;2;0;0;0;0;1',
      'PT · Projet test;2 Réalisation;Dave;2;0;0;0;0;1',
      'Q · Projet Q;;;0;0;1;0;0;0',
      'Q · Projet Q;1 Support;;0;0;1;0;0;0',
      'Q · Projet Q;1 Support;Erin;0;0;1;0;0;0',
    ]);
    const avant = await sansEffet(ctx, 200, () => exporter(m.adm, requete));
    expect(avant.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01-2027-03.csv"`,
    );
    expect(avant.body).toBe(attendu);
    const direct = await exporter(m.adm, `?${TROIS}&${RR}&regroupement=projet`);
    // Nouvelle imputation après l'arrêté : le bilan ne bouge pas, le direct la montre.
    await imputer(ctx, m.alice, m.a1.assignation, m.pt.id, '2027-02-18', 'brouillon', m.adm);
    const apres = await sansEffet(ctx, 200, () => exporter(m.adm, requete));
    expect(apres.body).toBe(attendu);
    const directApres = await exporter(m.adm, `?${TROIS}&${RR}&regroupement=projet`);
    expect(directApres.body).not.toBe(direct.body);
    expect(directApres.body).toContain('PT · Projet test;;;3;0;3;0,5;0;2');
  });

  it('RRS-7 : refus de l’export : affichage inconnu, colonnes en euros ou de charge vendue, rôles ; base inchangée', async () => {
    const m = await monde();
    const base = `?${TROIS}&regroupement=projet`;
    await sansEffet(
      ctx,
      400,
      () => exporter(m.adm, `${base}&affichage=realise`),
      'affichage inconnu',
    );
    await sansEffet(
      ctx,
      400,
      () => exporter(m.adm, `${base}&${RR}&colonnes=ressource.taux`),
      'colonne en euros',
    );
    await sansEffet(
      ctx,
      400,
      () => exporter(m.adm, `${base}&${RR}&colonnes=mesure.vendu`),
      'charge vendue',
    );
    await sansEffet(
      ctx,
      400,
      () => exporter(m.adm, `${base}&${RR}&colonnes=mesure.ecart_terminaison`),
      'écart à terminaison',
    );
    await sansEffet(ctx, 403, () => exporter(m.alice, `${base}&${RR}`), 'rôle ressource');
    await sansEffet(ctx, 401, () => exporter(undefined, `${base}&${RR}`), 'sans session');
    const leader = await sansEffet(ctx, 200, () => exporter(m.l, `${base}&${RR}`), 'leader direct');
    expect(leader.body).toContain('PT · Projet test;;;3;0;2;0,5;0;2');
    const a = await enregistrer(ctx, m.adm);
    await sansEffet(ctx, 403, () => exporter(m.l, `${base}&${RR}&arrete=${a.id}`), 'leader bilan');
    await sansEffet(ctx, 404, () => exporter(m.adm, `${base}&${RR}&arrete=99999`), 'bilan inconnu');
  });

  it('RRS-8 : modèles de vue : `realise-reste` enregistrable (administrateur, chef, leader métier) ; valeur inconnue refusée, base inchangée', async () => {
    const c = await comptes(ctx);
    for (const [qui, nom] of [
      [c.admin, 'Adm'],
      [c.chef, 'Chef'],
      [c.leader, 'Leader'],
    ] as const) {
      const r = await appel(ctx, qui).post(
        '/api/modeles-vue',
        complet(nom, { affichage: 'realise-reste' }),
      );
      expect(r.statusCode, r.body).toBe(201);
      expect((r.json() as Modele).affichage).toBe('realise-reste');
      const liste = await appel(ctx, qui).get('/api/modeles-vue');
      expect((liste.json() as Modele[]).map((x) => x.affichage)).toEqual(['realise-reste']);
    }
    const cree = (
      await appel(ctx, c.admin).post('/api/modeles-vue', complet('Autre'))
    ).json() as Modele;
    const p = await appel(ctx, c.admin).patch(`/api/modeles-vue/${cree.id}`, {
      affichage: 'realise-reste',
      regroupement: 'projet',
      colonnes: [],
    });
    expect(p.statusCode, p.body).toBe(200);
    expect((p.json() as Modele).affichage).toBe('realise-reste');
    // Valeur inconnue : 400, aucune ligne de plus, aucune modification.
    const avant = await empreinte(ctx);
    const refus = await appel(ctx, c.admin).post(
      '/api/modeles-vue',
      complet('Inconnu', { affichage: 'realise' }),
    );
    expect(refus.statusCode).toBe(400);
    expect(refus.json()).toEqual(INVALIDE);
    const refusPatch = await appel(ctx, c.admin).patch(`/api/modeles-vue/${cree.id}`, {
      affichage: 'x',
      regroupement: 'projet',
      colonnes: [],
    });
    expect(refusPatch.statusCode).toBe(400);
    expect(await empreinte(ctx)).toEqual(avant);
    // La contrainte SQL elle-même : trois valeurs.
    const { rows } = await ctx.pool.query<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'modele_vue_affichage_check'`,
    );
    expect(rows[0]!.def).toContain('realise-reste');
    await expect(
      ctx.pool.query(`UPDATE modele_vue SET affichage = 'realise' WHERE id = $1`, [cree.id]),
    ).rejects.toThrow(/modele_vue_affichage_check/);
  });
});
