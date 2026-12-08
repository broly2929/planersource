// Lot bilan-libelles (D-402), partie A : plus de « Dont non validé » dans l'export du tableau (SPEC §12.7 points 1, 8, 9,
// modifiés par D-402), SNV-1, SNV-2 et SNV-4. Monde ARC-1 (SPEC §12.7 point 16) : une imputation non validée (feuille
// soumise du 12/02/2027, Alice). La donnée `realise_non_valide` est gardée ; seul l'affichage change.
// Valeurs attendues : exemple ARX-1 de la SPEC (colonne retirée), recopiées.
import { describe, expect, it } from 'vitest';
import { normaliserColonnes } from '../src/charge/tableau.js';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, mondeArretes, type MondeMesures } from './arretes-helpers.js';
import { J_DIRECT } from './mesures-helpers.js';
import { comptes, INVALIDE } from './modeles-vue-helpers.js';

const entetes = (corps: string): string[] => corps.replace(/^﻿/, '').split('\r\n')[0]!.split(';');
const lignes = (corps: string): string[] => corps.replace(/^﻿/, '').split('\r\n');

describe('Export du tableau sans « Dont non validé » (SPEC §12.7 points 8 et 9)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);

  it('SNV-1 : export en direct (Charge, puis Réalisé / Reste) avec une imputation non validée : ni « Dont non validé » dans les en-têtes, ni le champ dans les lignes ; valeurs de réalisé inchangées', async () => {
    const m = await monde();
    const charge = await appel(ctx, m.adm).get(
      '/api/pilotage/export?debut=2027-01&fin=2027-03&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.reste',
    );
    expect(charge.statusCode, charge.body).toBe(200);
    expect(entetes(charge.body)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Réalisé à date',
      'Reste à faire',
      '01/2027',
      '02/2027',
      '03/2027',
    ]);
    expect(charge.body).not.toMatch(/non valid/i);
    // ARC-4 : paire A1 × Alice à J = 20/02/2027, réalisé à date 3 (dont 2 non validés, donnée gardée), reste 1,5.
    const alice = lignes(charge.body).find((l) =>
      l.startsWith('PT · Projet test;1 Conception;Alice;'),
    );
    expect(alice).toBe('PT · Projet test;1 Conception;Alice;3;1,5;1;2,5;1');
    for (const l of lignes(charge.body).filter((x) => x !== '')) {
      expect(l.split(';').length, l).toBe(8);
    }

    const rr = await appel(ctx, m.adm).get(
      '/api/pilotage/export?debut=2027-01&fin=2027-02&affichage=realise-reste&regroupement=projet&colonnes=mesure.realise,mesure.reste',
    );
    expect(rr.statusCode, rr.body).toBe(200);
    expect(entetes(rr.body)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Réalisé à date',
      'Reste à faire',
      '01/2027 Réalisé',
      '01/2027 Reste',
      '02/2027 Réalisé',
      '02/2027 Reste',
    ]);
    expect(rr.body).not.toMatch(/non valid/i);
    for (const l of lignes(rr.body).filter((x) => x !== '')) {
      expect(l.split(';').length, l).toBe(9);
    }

    const cout = await appel(ctx, m.adm).get(
      '/api/pilotage/export?debut=2027-01&fin=2027-03&affichage=cout&regroupement=ressource&colonnes=mesure.realise',
    );
    expect(cout.statusCode, cout.body).toBe(200);
    expect(entetes(cout.body)).toEqual([
      'Ressource',
      'Projet',
      'Activité',
      'Réalisé à date',
      '01/2027',
      '02/2027',
      '03/2027',
    ]);
  });

  it('SNV-2-r1 : export d’un bilan (`arrete=`) sans la colonne, valeurs de l’exemple ARX-1 ; `realise_non_valide` toujours dans l’API (bilan et direct) ; export dédié du bilan inchangé', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await appel(ctx, m.adm).get(
      `/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.reste,mesure.terminaison&arrete=${a.id}`,
    );
    expect(r.statusCode, r.body).toBe(200);
    const mois = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}/2027`);
    expect(lignes(r.body)).toEqual([
      `Projet;Activité;Ressource;Réalisé à date;Reste à faire;Terminaison;${mois.join(';')}`,
      'PT · Projet test;;;4;4,5;8,5;3;2,5;2;0;0;0;1;0;0;0;0;0',
      'PT · Projet test;1 Conception;;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;1 Conception;Alice;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
      'PT · Projet test;2 Réalisation;Dave;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
      'Q · Projet Q;;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      'Q · Projet Q;1 Support;Erin;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      '',
    ]);

    // Donnée gardée : le bilan (ARC-1, dont non validé 1 j pour la paire A1 × Alice) et le direct (ARC-4, 2 j).
    const bilan = await appel(ctx, m.adm).get(`/api/arretes/${a.id}?debut=2027-01`);
    expect(bilan.statusCode, bilan.body).toBe(200);
    expect(bilan.body).toMatch(/"realise_non_valide":1\b/);
    const direct = await appel(ctx, m.adm).get('/api/charge?debut=2027-01&mesures=oui');
    expect(direct.statusCode, direct.body).toBe(200);
    expect(direct.body).toMatch(/"realise_non_valide":2\b/);

    // Révision SNV-2-r1 (D-403, D-271) : l'export dédié du bilan n'a plus non plus de colonne « Dont non validé »
    // (avant : il la gardait, D-402 (4) (i), non ratifié ; décision du porteur du 2026-12-07).
    const dedie = await appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`);
    expect(dedie.statusCode).toBe(200);
    expect(entetes(dedie.body)).not.toContain('Dont non validé (j)');
    expect(entetes(dedie.body)).not.toContain('Dont non validé (€)');
  });
});

describe('Ancien identifiant de colonne (SPEC §12.7 points 9 et 19, D-402 (4) (ii))', () => {
  const ctx = useTestApp(() => J_DIRECT);

  it('SNV-4 : un modèle de vue qui porte l’ancien identifiant `mesure.non_valide` (posé en base) se lit sans erreur et son identifiant est ignoré à l’application ; refus 400 comme colonne inconnue à l’export et à la création, base inchangée', async () => {
    const { admin } = await comptes(ctx);
    await ctx.pool.query(
      `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes, equipe)
       VALUES ($1, 'Ancienne', 'charge', 'projet', $2, NULL)`,
      [admin.id, ['mesure.realise', 'mesure.non_valide', 'mesure.reste']],
    );
    const liste = await appel(ctx, admin).get('/api/modeles-vue');
    expect(liste.statusCode, liste.body).toBe(200);
    const [ancienne] = liste.json() as { nom: string; colonnes: string[] }[];
    expect(ancienne!.nom).toBe('Ancienne');
    // Règle existante de l'identifiant inconnu : ignoré, les colonnes connues et leur ordre sont gardés.
    expect(normaliserColonnes(ancienne!.colonnes)).toEqual(['mesure.realise', 'mesure.reste']);
    expect(normaliserColonnes(['mesure.non_valide'])).toEqual([]);

    const avant = (await ctx.pool.query('SELECT * FROM modele_vue ORDER BY id')).rows;
    const creation = await appel(ctx, admin).post('/api/modeles-vue', {
      nom: 'Neuve',
      affichage: 'charge',
      regroupement: 'projet',
      colonnes: ['mesure.non_valide'],
    });
    expect(creation.statusCode).toBe(400);
    expect(creation.json()).toEqual(INVALIDE);
    const export_ = await appel(ctx, admin).get(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.non_valide',
    );
    expect(export_.statusCode).toBe(400);
    expect(export_.json()).toEqual(INVALIDE);
    expect((await ctx.pool.query('SELECT * FROM modele_vue ORDER BY id')).rows).toEqual(avant);
  });
});
