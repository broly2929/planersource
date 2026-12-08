// Lot bilan-export (D-403) : l'export dédié du bilan (`GET /api/arretes/:id/export`) n'a plus de colonne « Dont non
// validé » (SPEC §12.7 point 11, modifié par D-403), SNV-5 et SNV-6 ; protection des en-têtes CSV renommés par
// `champTexte`, LIB-22 et LIB-23. Monde ARC-1 (SPEC §12.7 point 16) : une imputation non validée (12/02/2027, Alice).
// Valeurs attendues : exemple ARE-1 de la SPEC (colonnes retirées), recopiées.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, fichier, mondeArretes, type MondeMesures } from './arretes-helpers.js';
import { J_DIRECT } from './mesures-helpers.js';
import { patcher } from './parametres-helpers.js';

const premiereLigne = (corps: string): string => corps.replace(/^﻿/, '').split('\r\n')[0]!;
const TROIS = 'debut=2027-01&fin=2027-03';

const ENTETE_SPEC =
  'Projet;OTP;Activité;Ressource;Mois;Réalisé (j);Reste (j);Terminaison (j);Réalisé (€);Reste (€);Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé';
const LIGNES_SPEC = [
  'PT · Projet test;OTP-T;1 Conception;Alice;01/2027;1;0;1;600;0;600;6;1,5;non;non',
  'PT · Projet test;OTP-T;1 Conception;Alice;02/2027;1;1,5;2,5;400;600;1000;6;1,5;non;non',
  'PT · Projet test;OTP-T;1 Conception;Alice;03/2027;0;1;1;0;700;700;6;1,5;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;01/2027;2;0;2;800;0;800;3;-1;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;03/2027;0;1;1;0;400;400;3;-1;non;non',
  'PT · Projet test;OTP-T;2 Réalisation;Dave;07/2027;0;1;1;0;0;0;3;-1;oui;non',
  'Q · Projet Q;;1 Support;Erin;02/2027;1;0;1;0;0;0;;;non;non',
];

describe('Export dédié du bilan sans « Dont non validé » (SPEC §12.7 point 11, D-403)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);

  it('SNV-5 : bilan avec une imputation non validée : 15 colonnes, aucune « Dont non validé », autres valeurs de ARE-1 ; `realise_non_valide` toujours dans l’API ; base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const avant = await ctx.pool.query('SELECT * FROM arrete_ligne ORDER BY 1, 2, 3, 4, 5');
    const r = await appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.body).not.toMatch(/non valid/i);
    expect(r.body).toBe(fichier([ENTETE_SPEC.replace('OTP', "Code d'imputation"), ...LIGNES_SPEC]));
    for (const l of r.body
      .replace(/^﻿/, '')
      .split('\r\n')
      .filter((x) => x !== '')) {
      expect(l.split(';').length, l).toBe(15);
    }
    const lecture = await appel(ctx, m.adm).get(`/api/arretes/${a.id}?debut=2027-01`);
    expect(lecture.statusCode, lecture.body).toBe(200);
    expect(lecture.body).toMatch(/"realise_non_valide":1\b/);
    const apres = await ctx.pool.query('SELECT * FROM arrete_ligne ORDER BY 1, 2, 3, 4, 5');
    expect(apres.rows).toEqual(avant.rows);
  });

  it('SNV-6 : bilan en USD, libellés renommés : aucun en-tête « Dont non validé » (jours ni monnaie), 15 en-têtes', async () => {
    const m = await monde();
    expect((await patcher(ctx, m.adm, { monnaie: 'USD' })).statusCode).toBe(200);
    const a = await enregistrer(ctx, m.adm, 'Bilan USD');
    const l = await patcher(ctx, m.adm, { libelles: { realise: 'Actual', reste: 'ETC' } });
    expect(l.statusCode, l.body).toBe(200);
    const r = await appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`);
    expect(r.statusCode, r.body).toBe(200);
    const entetes = premiereLigne(r.body).split(';');
    expect(entetes).toHaveLength(15);
    expect(entetes.some((e) => /non valid/i.test(e))).toBe(false);
    expect(entetes.slice(5, 11)).toEqual([
      'Actual (j)',
      'ETC (j)',
      'Terminaison (j)',
      'Actual ($US)',
      'ETC ($US)',
      'Terminaison ($US)',
    ]);
  });
});

describe('Protection des en-têtes CSV renommés (champTexte, D-403)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);

  it('LIB-22 : libellés commençant par =, +, @ puis contenant « ; » ou un guillemet : en-têtes de l’export du tableau protégés', async () => {
    const m = await monde();
    const requete = `${TROIS}&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.reste,projet.otp`;
    const exporter = async () => {
      const r = await appel(ctx, m.adm).get(`/api/pilotage/export?${requete}`);
      expect(r.statusCode, r.body).toBe(200);
      return premiereLigne(r.body);
    };
    const a = await patcher(ctx, m.adm, {
      libelles: { realise: '=Réel', reste: '+Rest', code_imputation: '@Code' },
    });
    expect(a.statusCode, a.body).toBe(200);
    expect(await exporter()).toBe(
      "Projet;Activité;Ressource;'=Réel à date;'+Rest à faire;'@Code;01/2027;02/2027;03/2027",
    );
    const b = await patcher(ctx, m.adm, {
      libelles: { realise: 'A;B', reste: 'C"D', code_imputation: '-Z' },
    });
    expect(b.statusCode, b.body).toBe(200);
    expect(await exporter()).toBe(
      'Projet;Activité;Ressource;"A;B à date";"C""D à faire";\'-Z;01/2027;02/2027;03/2027',
    );
  });

  it('LIB-23 : mêmes libellés : en-têtes de l’export dédié du bilan protégés', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm, 'Bilan');
    const get = async () => {
      const r = await appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`);
      expect(r.statusCode, r.body).toBe(200);
      return premiereLigne(r.body);
    };
    const p1 = await patcher(ctx, m.adm, {
      libelles: { realise: '=Réel', reste: '+Rest', code_imputation: '@Code' },
    });
    expect(p1.statusCode, p1.body).toBe(200);
    expect(await get()).toBe(
      "Projet;'@Code;Activité;Ressource;Mois;'=Réel (j);'+Rest (j);Terminaison (j);'=Réel (€);'+Rest (€);Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé",
    );
    const p2 = await patcher(ctx, m.adm, {
      libelles: { realise: 'A;B', reste: 'C"D', code_imputation: '-Z' },
    });
    expect(p2.statusCode, p2.body).toBe(200);
    expect(await get()).toBe(
      'Projet;\'-Z;Activité;Ressource;Mois;"A;B (j)";"C""D (j)";Terminaison (j);"A;B (€)";"C""D (€)";Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé',
    );
  });
});
