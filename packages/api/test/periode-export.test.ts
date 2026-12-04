// Lot periode-1 (D-357) : paramètre `fin` de `GET /api/pilotage/export` (SPEC §12.7 points 29 à 31 et 39), PEX-1 à
// PEX-4 et PEX-6 à PEX-8 (PEX-5, non-régression : periode-reference.test.ts). Valeurs recopiées de la SPEC.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  BOM,
  enregistrer,
  fichier,
  J_FEVRIER,
  mondeArretes,
  sansEffet,
  type MondeMesures,
} from './arretes-helpers.js';
import { planifier } from './mesures-helpers.js';

const COLONNES_MESURES = 'mesure.realise,mesure.reste,mesure.terminaison';
const COLONNES_DISPO = 'ressource.disponible,ressource.ecart';

describe('Export du tableau avec `fin` (SPEC §12.7 points 29 à 31)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const exporter = (qui: Acteur | undefined, requete: string) =>
    appel(ctx, qui).get(`/api/pilotage/export${requete}`);

  it('PEX-1 : export de l’arrêté de ARX-1 avec `fin=2027-07` : `arrete-<id>-2027-01-2027-07.csv`, CRLF, BOM, fichier de la SPEC', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2027-01&fin=2027-07&affichage=charge&regroupement=projet&colonnes=${COLONNES_MESURES}&arrete=${a.id}`,
      ),
    );
    expect(r.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01-2027-07.csv"`,
    );
    expect(r.body.startsWith(BOM)).toBe(true);
    expect(r.body).toBe(
      fichier([
        'Projet;Activité;Ressource;Réalisé à date;Dont non validé;Reste à faire;Terminaison;01/2027;02/2027;03/2027;04/2027;05/2027;06/2027;07/2027',
        'PT · Projet test;;;4;1;4,5;8,5;3;2,5;2;0;0;0;1',
        'PT · Projet test;1 Conception;;2;1;2,5;4,5;1;2,5;1;0;0;0;0',
        'PT · Projet test;1 Conception;Alice;2;1;2,5;4,5;1;2,5;1;0;0;0;0',
        'PT · Projet test;2 Réalisation;;2;0;2;4;2;0;1;0;0;0;1',
        'PT · Projet test;2 Réalisation;Dave;2;0;2;4;2;0;1;0;0;0;1',
        'Q · Projet Q;;;1;0;0;1;0;1;0;0;0;0;0',
        'Q · Projet Q;1 Support;;1;0;0;1;0;1;0;0;0;0;0',
        'Q · Projet Q;1 Support;Erin;1;0;0;1;0;1;0;0;0;0;0',
      ]),
    );
  });

  it('PEX-2 : tableau en direct, période sans charge (04/2027 à 06/2027) : `pilotage-2027-04-2027-06.csv`, en-tête seul', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2027-04&fin=2027-06&affichage=charge&regroupement=projet&colonnes=${COLONNES_MESURES}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-04-2027-06.csv"',
    );
    expect(r.body).toBe(
      fichier([
        'Projet;Activité;Ressource;Réalisé à date;Dont non validé;Reste à faire;Terminaison;04/2027;05/2027;06/2027',
      ]),
    );
  });

  it('PEX-3 : arrêté de ARC-1, 12/2026 à 02/2027 : « Disponible (3 mois) » et « Écart (3 mois) » ; mois sans disponible figé vide', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2026-12&fin=2027-02&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=${a.id}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2026-12-2027-02.csv"`,
    );
    expect(r.body).toBe(
      fichier([
        'Ressource;Projet;Activité;Disponible (3 mois);Écart (3 mois);12/2026;01/2027;02/2027',
        'Alice;;;;;0;1;2,5',
        'Alice;Disponible;;;;;21;20',
        'Alice;Écart;;;;;20;17,5',
        'Alice;PT · Projet test;;;;0;1;2,5',
        'Alice;PT · Projet test;1 Conception;;;0;1;2,5',
        'Dave;;;;;0;2;0',
        'Dave;Disponible;;;;;21;20',
        'Dave;Écart;;;;;19;20',
        'Dave;PT · Projet test;;;;0;2;0',
        'Dave;PT · Projet test;2 Réalisation;;;0;2;0',
        'Erin;;;;;0;0;1',
        'Erin;Disponible;;;;;21;20',
        'Erin;Écart;;;;;21;19',
        'Erin;Q · Projet Q;;;;0;0;1',
        'Erin;Q · Projet Q;1 Support;;;0;0;1',
      ]),
    );
  });

  it('PEX-4 : arrêté de ARC-1, paramètres de ARC-6 : sans `fin` le fichier actuel ; avec `fin=2027-12` mêmes valeurs, nom à `fin`', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const base = `?debut=2027-01&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=${a.id}`;
    const sans = await sansEffet(ctx, 200, () => exporter(m.adm, base));
    expect(sans.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01.csv"`,
    );
    expect(sans.body.split('\r\n').find((l) => l.startsWith('Alice;;;'))).toBe(
      'Alice;;;261;256,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
    );
    const avec = await sansEffet(ctx, 200, () =>
      exporter(m.adm, base.replace('&affichage', '&fin=2027-12&affichage')),
    );
    expect(avec.headers['content-disposition']).toBe(
      `attachment; filename="arrete-${a.id}-2027-01-2027-12.csv"`,
    );
    expect(avec.body).toBe(sans.body);
  });

  it('PEX-6 : tableau en direct sur 36 mois, 12 mois avec `fin`, 1 mois : colonnes de mois, nom, libellés, « Total de la période » sur N mois', async () => {
    const m = await monde();
    await planifier(ctx, m.a2.assignation, '2028-05-15', 1);
    const colonnes = `${COLONNES_DISPO},mesure.total`;
    const ligne = (corps: string, debut: string) =>
      corps
        .replace(BOM, '')
        .split('\r\n')
        .find((l) => l.startsWith(debut));

    // 36 mois.
    const r = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2027-01&fin=2029-12&affichage=charge&regroupement=ressource&colonnes=${colonnes}`,
      ),
    );
    expect(r.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-01-2029-12.csv"',
    );
    const lignes = r.body.replace(BOM, '').split('\r\n');
    const entetes = lignes[0]!.split(';');
    expect(entetes.slice(0, 6)).toEqual([
      'Ressource',
      'Projet',
      'Activité',
      'Disponible (36 mois)',
      'Écart (36 mois)',
      'Total de la période',
    ]);
    expect(entetes).toHaveLength(6 + 36);
    expect(entetes[6]).toBe('01/2027');
    expect(entetes[41]).toBe('12/2029');
    for (const l of lignes.slice(1, -1)) expect(l.split(';')).toHaveLength(6 + 36);
    // Dave : 2 + 1 (03/2027) + 1 (07/2027) + 1 (05/2028) = 5 sur 36 mois ; Alice : 1 + 2,5 + 1 = 4,5.
    expect(ligne(r.body, 'Dave;;;')!.split(';')[5]).toBe('5');
    expect(ligne(r.body, 'Alice;;;')!.split(';')[5]).toBe('4,5');
    // Disponible de la période = somme de la ligne « Disponible » ; écart = disponible − charge de la période.
    const somme = (l: string) =>
      l
        .split(';')
        .slice(6)
        .reduce((s, v) => s + Number(v.replace(',', '.')), 0);
    const dispoAlice = Math.round(somme(ligne(r.body, 'Alice;Disponible;;')!) * 100) / 100;
    expect(ligne(r.body, 'Alice;;;')!.split(';')[3]).toBe(String(dispoAlice).replace('.', ','));
    expect(ligne(r.body, 'Alice;;;')!.split(';')[4]).toBe(
      String(Math.round((dispoAlice - 4.5) * 100) / 100).replace('.', ','),
    );

    // `fin` = `debut` + 11 : libellés actuels, nom à `fin`, total sur 12 mois (Dave : 4).
    const douze = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2027-01&fin=2027-12&affichage=charge&regroupement=ressource&colonnes=${colonnes}`,
      ),
    );
    expect(douze.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-01-2027-12.csv"',
    );
    expect(douze.body.split('\r\n')[0]!.replace(BOM, '').split(';').slice(3, 6)).toEqual([
      'Disponible (12 mois)',
      'Écart (12 mois)',
      'Total de la période',
    ]);
    expect(ligne(douze.body, 'Dave;;;')!.split(';')[5]).toBe('4');
    expect(ligne(douze.body, 'Alice;;;')!.slice(0, 20)).toBe('Alice;;;261;256,5;4,');

    // Un mois.
    const un = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2027-03&fin=2027-03&affichage=charge&regroupement=ressource&colonnes=${colonnes}`,
      ),
    );
    expect(un.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-03-2027-03.csv"',
    );
    expect(un.body.split('\r\n')[0]!.replace(BOM, '').split(';').slice(3)).toEqual([
      'Disponible (1 mois)',
      'Écart (1 mois)',
      'Total de la période',
      '03/2027',
    ]);

    // Coût, « Par projet » : même nom et mêmes colonnes de mois.
    const cout = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        '?debut=2027-01&fin=2029-12&affichage=cout&regroupement=projet&colonnes=mesure.total',
      ),
    );
    expect(cout.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-2027-01-2029-12.csv"',
    );
    expect(cout.body.split('\r\n')[0]!.split(';')).toHaveLength(3 + 1 + 36);
  });

  it('PEX-7 : `fin` refusée : 400 sans `Content-Disposition` ni fichier ; le nom du fichier ne contient que chiffres et tirets (SEC-11)', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const base = '?debut=2027-01&affichage=charge&regroupement=projet';
    for (const fin of [
      '2030-01',
      '2026-12',
      '2027-13',
      '2027-1',
      '',
      '2027-03&fin=2027-04',
      '2027-03%0d%0aX-Injecte:%201',
      '2027-03%22%3Bx%3D1',
      '2027-03%2F..%2F..',
    ]) {
      for (const arrete of ['', `&arrete=${a.id}`]) {
        const r = await sansEffet(
          ctx,
          400,
          () => exporter(m.adm, `${base}&fin=${fin}${arrete}`),
          fin,
        );
        expect(r.headers['content-disposition']).toBeUndefined();
        expect(r.headers['x-injecte']).toBeUndefined();
        expect(r.json()).toEqual({ erreur: 'Données invalides' });
      }
    }
    for (const arrete of ['', `&arrete=${a.id}`]) {
      const r = await sansEffet(ctx, 200, () => exporter(m.adm, `${base}&fin=2027-03${arrete}`));
      expect(String(r.headers['content-disposition'])).toMatch(
        /^attachment; filename="(pilotage|arrete-\d+)-2027-01-2027-03\.csv"$/,
      );
    }
  });

  it('PEX-8-r1 : arrêté avec `fin` : colonnes « Disponible » et « Écart » vides si un mois n’a pas de disponible figé, valeurs sinon', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const get = (debut: string, fin: string) =>
      exporter(
        m.adm,
        `?debut=${debut}&fin=${fin}&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=${a.id}`,
      );
    const racine = (corps: string, nom: string) =>
      corps
        .split('\r\n')
        .find((l) => l.startsWith(`${nom};;;`))!
        .split(';');

    // Tous les mois figés (01/2027 à 06/2027) : disponible = 21 + 20 + 23 + 22 + 21 + 22 (ligne « Disponible » de ARC-6).
    const plein = await sansEffet(ctx, 200, () => get('2027-01', '2027-06'));
    expect(racine(plein.body, 'Alice').slice(3, 5)).toEqual(['129', '124,5']);
    expect(plein.body).toContain('Alice;Disponible;;;;21;20;23;22;21;22');

    // Un mois de la période sans disponible figé (12/2026) : colonnes vides, ligne « Disponible » vide en 12/2026 seulement.
    const trou = await sansEffet(ctx, 200, () => get('2026-12', '2027-01'));
    expect(racine(trou.body, 'Alice').slice(3, 5)).toEqual(['', '']);
    expect(trou.body).toContain('Alice;Disponible;;;;;21');
    expect(trou.body).toContain('Alice;Écart;;;;;20');

    // Au-delà des 12 mois figés : 2028 vide.
    const long = await sansEffet(ctx, 200, () => get('2027-01', '2028-12'));
    expect(racine(long.body, 'Alice').slice(3, 5)).toEqual(['', '']);
    expect(long.body).toContain(
      'Alice;Disponible;;;;21;20;23;22;21;22;22;22;22;21;22;23;;;;;;;;;;;;',
    );

    // Sans `fin` : même règle (révision -r1, D-360) : 12/2026 sans disponible figé, colonnes vides, jamais 0.
    const sans = await sansEffet(ctx, 200, () =>
      exporter(
        m.adm,
        `?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=${a.id}`,
      ),
    );
    expect(racine(sans.body, 'Alice').slice(3, 5)).toEqual(['', '']);
    expect(sans.body).toContain('Alice;Disponible;;;;;21');
  });
});
