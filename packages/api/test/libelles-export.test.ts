// Lot libelles (D-400) : en-têtes des exports CSV (SPEC §8 « Paramètres (param, D-374) » point 10 c et f), LIB-7 à LIB-10.
// Les en-têtes suivent les libellés en vigueur au moment de l'export ; valeurs et lignes inchangées. Valeurs du porteur :
// « Actual », « ETC », « OTP » (2026-12-07). Monde ARC-1 (SPEC §12.7 point 16), date du jour J = 20/02/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, mondeArretes, type MondeMesures } from './arretes-helpers.js';
import { J_DIRECT } from './mesures-helpers.js';
import { creerMondeCouts, JOUR } from './couts-helpers.js';
import { patcher } from './parametres-helpers.js';

const entetes = (corps: string): string[] => corps.replace(/^﻿/, '').split('\r\n')[0]!.split(';');
const corpsSansEntete = (corps: string): string => corps.split('\r\n').slice(1).join('\r\n');
const COLONNES = 'mesure.realise,mesure.reste,projet.otp,activite.otp';
const TROIS = 'debut=2027-01&fin=2027-03';

describe('En-têtes des exports et libellés (SPEC §8 point 10 c et f)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const exporter = async (m: MondeMesures, requete: string) => {
    const r = await appel(ctx, m.adm).get(`/api/pilotage/export?${requete}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.body;
  };

  it('LIB-7-r1 : export en « Réalisé / Reste » avec « Actual », « ETC » et « OTP » : en-têtes renommés, lignes inchangées', async () => {
    const m = await monde();
    const requete = `${TROIS}&affichage=realise-reste&regroupement=projet&colonnes=${COLONNES}`;
    const defaut = await exporter(m, requete);
    const r = await patcher(ctx, m.adm, {
      libelles: { realise: 'Actual', reste: 'ETC', code_imputation: 'OTP' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const renomme = await exporter(m, requete);
    expect(entetes(renomme)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Actual à date',
      'ETC à faire',
      'OTP',
      'OTP effectif',
      '01/2027 Actual',
      '01/2027 ETC',
      '02/2027 Actual',
      '02/2027 ETC',
      '03/2027 Actual',
      '03/2027 ETC',
    ]);
    expect(corpsSansEntete(renomme)).toBe(corpsSansEntete(defaut));
  });

  it('LIB-8-r1 : sans libellé enregistré : « Réalisé à date », « Reste à faire », « Code d’imputation », « Code d’imputation effectif », « MM/AAAA Réalisé » et « MM/AAAA Reste » ; mode Charge : mois inchangés', async () => {
    const m = await monde();
    expect(
      entetes(
        await exporter(
          m,
          `${TROIS}&affichage=realise-reste&regroupement=projet&colonnes=${COLONNES}`,
        ),
      ),
    ).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Réalisé à date',
      'Reste à faire',
      "Code d'imputation",
      "Code d'imputation effectif",
      '01/2027 Réalisé',
      '01/2027 Reste',
      '02/2027 Réalisé',
      '02/2027 Reste',
      '03/2027 Réalisé',
      '03/2027 Reste',
    ]);
    await patcher(ctx, m.adm, { libelles: { realise: 'Actual', reste: 'ETC' } });
    expect(
      entetes(
        await exporter(m, `${TROIS}&affichage=charge&regroupement=projet&colonnes=${COLONNES}`),
      ),
    ).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Actual à date',
      'ETC à faire',
      "Code d'imputation",
      "Code d'imputation effectif",
      '01/2027',
      '02/2027',
      '03/2027',
    ]);
  });

  it('LIB-10-r1 : export d’un bilan enregistré avant le renommage : en-têtes aux libellés du moment, lignes figées inchangées', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm, 'Bilan');
    const url = `/api/arretes/${a.id}/export`;
    const avant = (await appel(ctx, m.adm).get(url)).body;
    expect(entetes(avant).slice(0, 10)).toEqual([
      'Projet',
      "Code d'imputation",
      'Activité',
      'Ressource',
      'Mois',
      'Réalisé (j)',
      'Reste (j)',
      'Terminaison (j)',
      'Réalisé (€)',
      'Reste (€)',
    ]);
    await patcher(ctx, m.adm, {
      libelles: { realise: 'Actual', reste: 'ETC', code_imputation: 'OTP' },
    });
    const apres = (await appel(ctx, m.adm).get(url)).body;
    expect(entetes(apres).slice(0, 10)).toEqual([
      'Projet',
      'OTP',
      'Activité',
      'Ressource',
      'Mois',
      'Actual (j)',
      'ETC (j)',
      'Terminaison (j)',
      'Actual (€)',
      'ETC (€)',
    ]);
    expect(corpsSansEntete(apres)).toBe(corpsSansEntete(avant));
  });
});

describe('Export des coûts d’un projet et libellés (SPEC §8 point 10 c et f, §12.4)', () => {
  const ctx = useTestApp(() => JOUR);

  it('LIB-9 : en-têtes « Code d’imputation » et « Reste » par défaut, « OTP » et « ETC » après renommage', async () => {
    const m = await creerMondeCouts(ctx);
    const url = `/api/projets/${m.projet.id}/couts/export`;
    const defaut = await appel(ctx, m.admin).get(url);
    expect(entetes(defaut.body).slice(0, 6)).toEqual([
      'WBS',
      'Activité',
      "Code d'imputation",
      'Charge assignée',
      'Charge réelle',
      'Reste',
    ]);
    const r = await patcher(ctx, m.admin, {
      libelles: { reste: 'ETC', code_imputation: 'OTP' },
    });
    expect(r.statusCode, r.body).toBe(200);
    const renomme = await appel(ctx, m.admin).get(url);
    expect(entetes(renomme.body).slice(0, 6)).toEqual([
      'WBS',
      'Activité',
      'OTP',
      'Charge assignée',
      'Charge réelle',
      'ETC',
    ]);
    expect(corpsSansEntete(renomme.body)).toBe(corpsSansEntete(defaut.body));
  });
});
