// Lot arretes-3 (D-341) : export de l'arrêté (SPEC §12.7 point 12), paramètre `arrete` de `GET /api/pilotage/export`
// (point 9), ARE-1 à ARE-4, ARC-6 à ARC-8, ARX-1, ARX-2, ARX-11. Valeurs recopiées de SPEC §12.7 point 16.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  enregistrer,
  fichier,
  J_FEVRIER,
  mondeArretes,
  sansEffet,
  type MondeMesures,
} from './arretes-helpers.js';

const MOIS = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}/2027`).join(
  ';',
);
const ENTETE =
  'Projet;OTP;Activité;Ressource;Mois;Réalisé (j);Dont non validé (j);Reste (j);Terminaison (j);Réalisé (€);Dont non validé (€);Reste (€);Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé';
const LIGNES_PT = [
  'PT · Projet test;OTP-T;1 Conception;Alice;01/2027;1;0;0;1;600;0;0;600;6;1,5;non;non',
  'PT · Projet test;OTP-T;1 Conception;Alice;02/2027;1;1;1,5;2,5;400;400;600;1000;6;1,5;non;non',
  'PT · Projet test;OTP-T;1 Conception;Alice;03/2027;0;0;1;1;0;0;700;700;6;1,5;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;01/2027;2;0;0;2;800;0;0;800;3;-1;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;03/2027;0;0;1;1;0;0;400;400;3;-1;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;07/2027;0;0;1;1;0;0;0;0;3;-1;oui;non',
];
const LIGNE_Q = 'Q · Projet Q;;1 Support;Erin;02/2027;1;0;0;1;0;0;0;0;;;non;non';

describe("Export de l'arrêté et paramètre `arrete` du tableau (SPEC §12.7 points 9 et 12)", () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const exporter = (qui: Acteur | undefined, id: number | string) =>
    appel(ctx, qui).get(`/api/arretes/${id}/export`);
  const tableau = (qui: Acteur | undefined, requete: string) =>
    appel(ctx, qui).get(`/api/pilotage/export${requete}`);

  it("ARE-1 : export de l'arrêté de ARC-1 par Adm : le fichier de la SPEC", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () => exporter(m.adm, a.id));
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-2027-02-15-${a.id}.csv"`,
    );
    expect(r.body).toBe(fichier([ENTETE, ...LIGNES_PT, LIGNE_Q]));
  });

  it("ARE-2 : même arrêté par C : l'en-tête et les six lignes de PT", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () => exporter(m.c, a.id));
    expect(r.body).toBe(fichier([ENTETE, ...LIGNES_PT]));
  });

  it('ARE-3 : refus : 401 ; 403 (leader métier, rôle ressource) ; 404 (inconnu, mal formé, invisible) ; base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    await sansEffet(ctx, 401, () => exporter(undefined, a.id));
    for (const qui of [m.l, m.alice]) {
      const r = await sansEffet(ctx, 403, () => exporter(qui, a.id));
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    for (const id of ['0', '999999', 'abc', '99999999999999999999']) {
      await sansEffet(ctx, 404, () => exporter(m.adm, id), id);
    }
    await sansEffet(ctx, 404, () => exporter(m.k, a.id));
    const h = await sansEffet(ctx, 200, () => exporter(m.h, a.id));
    expect(h.body).toBe(fichier([ENTETE, LIGNE_Q]));
  });

  it('ARE-4 : tri (projets par code sans casse, puis activités WBS, ressources par nom, mois) ; vendu vide sans charge vendue ; booléens oui/non ; planning non recalculé', async () => {
    const m = await monde();
    await appel(ctx, m.adm).patch(`/api/activites/${m.a1.id}`, { nom: 'Conception 2' });
    const a = await enregistrer(ctx, m.adm);
    const lignes = (await exporter(m.adm, a.id)).body.split('\r\n');
    expect(lignes[1]!.startsWith('PT · Projet test;OTP-T;1 Conception 2;Alice;01/2027')).toBe(true);
    expect(lignes[1]!.endsWith(';non;oui')).toBe(true);
    expect(lignes[4]!.endsWith(';non;oui')).toBe(true);
    expect(lignes[7]).toBe(LIGNE_Q);
    expect(lignes[7]!.split(';').slice(13, 15)).toEqual(['', '']);
  });

  it('ARC-6 : arrêté « Par ressource », Charge, colonnes disponible et écart : valeurs de la SPEC', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      tableau(
        m.adm,
        `?debut=2027-01&affichage=charge&regroupement=ressource&colonnes=ressource.disponible,ressource.ecart&arrete=${a.id}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01.csv"`,
    );
    const lignes = r.body.replace('﻿', '').split('\r\n');
    expect(lignes[0]).toBe(
      `Ressource;Projet;Activité;Disponible (12 mois);Écart (12 mois);${MOIS}`,
    );
    const racine = (nom: string) => lignes.find((l) => l.startsWith(`${nom};;;`));
    expect(racine('Alice')).toBe('Alice;;;261;256,5;1;2,5;1;0;0;0;0;0;0;0;0;0');
    expect(racine('Dave')!.split(';').slice(5)).toEqual([
      '2',
      '0',
      '1',
      '0',
      '0',
      '0',
      '1',
      '0',
      '0',
      '0',
      '0',
      '0',
    ]);
    expect(racine('Erin')!.split(';').slice(5)).toEqual([
      '0',
      '1',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
      '0',
    ]);
  });

  it('ARC-7 : arrêté « Par ressource », Coût, colonne taux : valeurs de la SPEC', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      tableau(
        m.adm,
        `?debut=2027-01&affichage=cout&regroupement=ressource&colonnes=ressource.taux&arrete=${a.id}`,
      ),
    );
    const lignes = r.body.replace('﻿', '').split('\r\n');
    const racine = (nom: string) => lignes.find((l) => l.startsWith(`${nom};;;`))!;
    expect(racine('Alice')).toBe('Alice;;;400;600;1000;700;0;0;0;0;0;0;0;0;0');
    expect(racine('Dave')).toBe('Dave;;;400;800;0;400;0;0;0;0;0;0;0;0;0');
    expect(racine('Erin')).toBe('Erin;;;;0;0;0;0;0;0;0;0;0;0;0;0');
  });

  it('ARE-5 : planning non recalculé (ARC-8) : badge PT vrai, Q faux, dans le fichier', async () => {
    const m = await monde();
    await appel(ctx, m.adm).patch(`/api/activites/${m.a1.id}`, { nom: 'Étude' });
    const a = await enregistrer(ctx, m.adm);
    const lignes = (await exporter(m.adm, a.id)).body.split('\r\n');
    expect(lignes.filter((l) => l.startsWith('PT'))).toHaveLength(6);
    expect(lignes.filter((l) => l.startsWith('PT')).every((l) => l.endsWith(';oui'))).toBe(true);
    expect(lignes.find((l) => l.startsWith('Q'))!.endsWith(';non')).toBe(true);
  });

  it("ARX-1 : export du tableau de l'arrêté, Charge, Par projet, réalisé, reste, terminaison : fichier de la SPEC", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      tableau(
        m.adm,
        `?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.reste,mesure.terminaison&arrete=${a.id}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01.csv"`,
    );
    expect(r.body).toBe(
      fichier([
        `Projet;Activité;Ressource;Réalisé à date;Dont non validé;Reste à faire;Terminaison;${MOIS}`,
        'PT · Projet test;;;4;1;4,5;8,5;3;2,5;2;0;0;0;1;0;0;0;0;0',
        'PT · Projet test;1 Conception;;2;1;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;1 Conception;Alice;2;1;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;;2;0;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;Dave;2;0;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
        'Q · Projet Q;;;1;0;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;;1;0;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;Erin;1;0;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
  });

  it('ARX-12 : arrêté (ARX-2), Charge avec vendu ou écart : 400 sans fichier ; Coût : 200, fichier de la SPEC ; leader métier : 403', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    for (const colonnes of ['mesure.vendu', 'mesure.ecart_terminaison']) {
      const r = await sansEffet(ctx, 400, () =>
        tableau(
          m.adm,
          `?debut=2027-01&affichage=charge&regroupement=projet&colonnes=${colonnes}&arrete=${a.id}`,
        ),
      );
      expect(r.headers['content-disposition']).toBeUndefined();
    }
    const r = await sansEffet(ctx, 200, () =>
      tableau(
        m.adm,
        `?debut=2027-01&affichage=cout&regroupement=projet&colonnes=mesure.vendu,mesure.ecart_terminaison&arrete=${a.id}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01.csv"`,
    );
    expect(r.body).toBe(
      fichier([
        `Projet;Activité;Ressource;Vendu (j);Écart à terminaison (j);${MOIS}`,
        'PT · Projet test;;;9;0,5;1400;1000;1100;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;1 Conception;;6;1,5;600;1000;700;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;1 Conception;Alice;;;600;1000;700;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;;3;-1;800;0;400;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;Dave;;;800;0;400;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;;;;;0;0;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;;;;0;0;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;Erin;;;0;0;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
    await sansEffet(ctx, 403, () =>
      tableau(m.l, `?debut=2027-01&affichage=cout&regroupement=projet&arrete=${a.id}`),
    );
  });

  it('ARX-11 : `arrete` : 403 (ressource, leader métier) avant 400 avant 404 ; inconnu, mal formé, invisible : 404 ; chef : ses projets seuls ; base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const base = '?debut=2027-01&affichage=charge&regroupement=projet';
    await sansEffet(ctx, 401, () => tableau(undefined, `${base}&arrete=${a.id}`));
    await sansEffet(ctx, 403, () => tableau(m.alice, `${base}&arrete=${a.id}`));
    await sansEffet(ctx, 403, () => tableau(m.l, `${base}&arrete=${a.id}`));
    await sansEffet(ctx, 403, () => tableau(m.l, `?arrete=zzz`));
    await sansEffet(ctx, 400, () =>
      tableau(m.adm, `?affichage=charge&regroupement=projet&arrete=${a.id}`),
    );
    await sansEffet(ctx, 400, () => tableau(m.adm, `${base}&colonnes=nimporte&arrete=999999`));
    for (const id of ['999999', 'abc', '0', '99999999999999999999']) {
      const r = await sansEffet(ctx, 404, () => tableau(m.adm, `${base}&arrete=${id}`), id);
      expect(r.json()).toEqual({ erreur: 'Introuvable' });
    }
    await sansEffet(ctx, 404, () => tableau(m.k, `${base}&arrete=${a.id}`));
    const c = await sansEffet(ctx, 200, () => tableau(m.c, `${base}&arrete=${a.id}`));
    expect(c.body).toContain('PT · Projet test');
    expect(c.body).not.toContain('Projet Q');
    const filtre = await sansEffet(ctx, 200, () =>
      tableau(m.adm, `${base}&equipe=aucune&arrete=${a.id}`),
    );
    expect(filtre.body).toContain('Projet Q');
    expect(filtre.body).not.toContain('Projet test');
  });
});
