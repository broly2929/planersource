// Lot arretes-2 (D-339) : `GET /api/pilotage/export` (SPEC §12.7 point 9), ARX-2 à ARX-9 (ARX-1 : arretes-3).
// Valeurs attendues recopiées de SPEC §12.7 point 16 (ARX-1, ARX-2 révisé par D-338), date du jour du serveur
// J = 15/02/2027 : le tableau en direct donne les mêmes valeurs que l'arrêté de ARC-1 (A = 15/02/2027).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  chefLecteurDePt,
  creerMondeMesures,
  J_FEVRIER,
  sansEffet,
  type MondeMesures,
} from './mesures-helpers.js';

const BOM = '﻿';
const MOIS = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}/2027`).join(
  ';',
);
const fichier = (lignes: string[]) => `${BOM}${lignes.join('\r\n')}\r\n`;

const REQUETE = '?debut=2027-01&affichage=charge&regroupement=projet';

describe('Export du tableau : GET /api/pilotage/export (SPEC §12.7 point 9)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => creerMondeMesures(ctx);
  const get = (qui: Acteur | undefined, requete: string) =>
    appel(ctx, qui).get(`/api/pilotage/export${requete}`);

  it('ARX-2 : vendu et écart : 400 en Charge ; 200 en Coût avec le fichier de la SPEC ; 403 leader métier', async () => {
    const m = await monde();
    for (const colonnes of [
      'mesure.vendu',
      'mesure.ecart_terminaison',
      'mesure.vendu,mesure.ecart_terminaison',
    ]) {
      const r = await sansEffet(ctx, 400, () => get(m.adm, `${REQUETE}&colonnes=${colonnes}`));
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
      expect(r.headers['content-disposition']).toBeUndefined();
    }
    const res = await sansEffet(ctx, 200, () =>
      get(
        m.adm,
        '?debut=2027-01&affichage=cout&regroupement=projet&colonnes=mesure.vendu,mesure.ecart_terminaison',
      ),
    );
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="pilotage-2027-01.csv"');
    expect(res.body).toBe(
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
      get(m.l, '?debut=2027-01&affichage=cout&regroupement=projet&colonnes=mesure.vendu'),
    );
  });

  it('ARX-3-r1 : Charge, Par projet, réalisé, reste et terminaison : le fichier de ARX-1 (valeurs de la SPEC)', async () => {
    const m = await monde();
    const res = await sansEffet(ctx, 200, () =>
      get(m.adm, `${REQUETE}&colonnes=mesure.realise,mesure.reste,mesure.terminaison`),
    );
    expect(res.headers['content-disposition']).toBe('attachment; filename="pilotage-2027-01.csv"');
    expect(res.body).toBe(
      fichier([
        `Projet;Activité;Ressource;Réalisé à date;Reste à faire;Terminaison;${MOIS}`,
        'PT · Projet test;;;4;4,5;8,5;3;2,5;2;0;0;0;1;0;0;0;0;0',
        'PT · Projet test;1 Conception;;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;1 Conception;Alice;2;2,5;4,5;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
        'PT · Projet test;2 Réalisation;Dave;2;2;4;2;0;1;0;0;0;1;0;0;0;0;0',
        'Q · Projet Q;;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
        'Q · Projet Q;1 Support;Erin;1;0;1;0;1;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
  });

  it('ARX-4 : Charge, Par ressource : ligne « Disponible », « (inactif) », filtre d’équipe', async () => {
    const m = await monde();
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [m.erin.id]);
    const res = await sansEffet(ctx, 200, () =>
      get(m.adm, '?debut=2027-01&affichage=charge&regroupement=ressource'),
    );
    const dispo = '21;20;23;22;21;22;22;22;22;21;22;23';
    expect(res.body).toBe(
      fichier([
        `Ressource;Projet;Activité;${MOIS}`,
        'Alice;;;1;2,5;1;0;0;0;0;0;0;0;0;0',
        `Alice;Disponible;;${dispo}`,
        'Alice;Écart;;20;17,5;22;22;21;22;22;22;22;21;22;23',
        'Alice;PT · Projet test;;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'Alice;PT · Projet test;1 Conception;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'Dave;;;2;0;1;0;0;0;1;0;0;0;0;0',
        `Dave;Disponible;;${dispo}`,
        'Dave;Écart;;19;20;22;22;21;22;21;22;22;21;22;23',
        'Dave;PT · Projet test;;2;0;1;0;0;0;1;0;0;0;0;0',
        'Dave;PT · Projet test;2 Réalisation;2;0;1;0;0;0;1;0;0;0;0;0',
        'Erin (inactif);;;0;1;0;0;0;0;0;0;0;0;0;0',
        `Erin (inactif);Disponible;;${dispo}`,
        'Erin (inactif);Écart;;21;19;23;22;21;22;22;22;22;21;22;23',
        'Erin (inactif);Q · Projet Q;;0;1;0;0;0;0;0;0;0;0;0;0',
        'Erin (inactif);Q · Projet Q;1 Support;0;1;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
    const dev = await get(
      m.adm,
      `?debut=2027-01&affichage=charge&regroupement=ressource&equipe=${m.dev}`,
    );
    expect(dev.statusCode).toBe(200);
    expect(dev.body).not.toContain('Erin');
    expect(dev.body).toContain('Alice;;;');
    expect(dev.body).toContain('Dave;;;');
  });

  it('ARX-10 : Charge, Par ressource : ligne « Écart » après « Disponible » ; absente en Coût et en Par projet', async () => {
    const m = await monde();
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [m.erin.id]);
    const res = await sansEffet(ctx, 200, () =>
      get(m.adm, '?debut=2027-01&affichage=charge&regroupement=ressource'),
    );
    const dispo = '21;20;23;22;21;22;22;22;22;21;22;23';
    expect(res.body).toBe(
      fichier([
        `Ressource;Projet;Activité;${MOIS}`,
        'Alice;;;1;2,5;1;0;0;0;0;0;0;0;0;0',
        `Alice;Disponible;;${dispo}`,
        'Alice;Écart;;20;17,5;22;22;21;22;22;22;22;21;22;23',
        'Alice;PT · Projet test;;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'Alice;PT · Projet test;1 Conception;1;2,5;1;0;0;0;0;0;0;0;0;0',
        'Dave;;;2;0;1;0;0;0;1;0;0;0;0;0',
        `Dave;Disponible;;${dispo}`,
        'Dave;Écart;;19;20;22;22;21;22;21;22;22;21;22;23',
        'Dave;PT · Projet test;;2;0;1;0;0;0;1;0;0;0;0;0',
        'Dave;PT · Projet test;2 Réalisation;2;0;1;0;0;0;1;0;0;0;0;0',
        'Erin (inactif);;;0;1;0;0;0;0;0;0;0;0;0;0',
        `Erin (inactif);Disponible;;${dispo}`,
        'Erin (inactif);Écart;;21;19;23;22;21;22;22;22;22;21;22;23',
        'Erin (inactif);Q · Projet Q;;0;1;0;0;0;0;0;0;0;0;0;0',
        'Erin (inactif);Q · Projet Q;1 Support;0;1;0;0;0;0;0;0;0;0;0;0',
      ]),
    );
    const colonnes = await get(
      m.adm,
      '?debut=2027-01&affichage=charge&regroupement=ressource&colonnes=ressource.equipe',
    );
    expect(colonnes.body).toContain('Alice;Écart;;;20;17,5;');
    for (const q of ['?debut=2027-01&affichage=cout&regroupement=ressource', REQUETE]) {
      const r = await sansEffet(ctx, 200, () => get(m.adm, q), q);
      expect(r.body).not.toContain('Écart;');
    }
  });

  it('ARX-5 : refus : 401 ; 403 avant 400 ; 400 (paramètres, colonnes) ; base inchangée', async () => {
    const m = await monde();
    await sansEffet(ctx, 401, () => get(undefined, REQUETE));
    for (const qui of [m.alice]) {
      for (const q of [REQUETE, '', '?debut=x']) await sansEffet(ctx, 403, () => get(qui, q), q);
    }
    // Leader métier : Coût toujours 403, même avec des paramètres invalides ; Charge : 400 normal.
    for (const q of [
      '?debut=2027-01&affichage=cout&regroupement=projet',
      '?debut=x&affichage=cout&regroupement=projet',
      '?debut=2027-01&affichage=cout&regroupement=projet&colonnes=inconnue',
    ]) {
      const r = await sansEffet(ctx, 403, () => get(m.l, q), q);
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    const invalides = [
      '',
      '?affichage=charge&regroupement=projet',
      '?debut=2027-13&affichage=charge&regroupement=projet',
      '?debut=1999-12&affichage=charge&regroupement=projet',
      '?debut=2027-01&regroupement=projet',
      '?debut=2027-01&affichage=autre&regroupement=projet',
      '?debut=2027-01&affichage=charge',
      '?debut=2027-01&affichage=charge&regroupement=autre',
      `${REQUETE}&equipe=abc`,
      `${REQUETE}&colonnes=inconnue`,
      `${REQUETE}&colonnes=mesure.total,mesure.total`,
      `${REQUETE}&colonnes=ressource.taux`,
      `${REQUETE}&colonnes=mesure.vendu`,
      `${REQUETE}&colonnes=mesure.ecart_terminaison`,
      `${REQUETE}&colonnes=mesure.total,`,
    ];
    for (const q of invalides) {
      for (const qui of [m.adm, m.l, m.c]) {
        const r = await sansEffet(ctx, 400, () => get(qui, q), `${q}`);
        expect(r.json()).toEqual({ erreur: 'Données invalides' });
      }
    }
    // Colonne en euros acceptée en Coût.
    const ok = await get(
      m.adm,
      '?debut=2027-01&affichage=cout&regroupement=ressource&colonnes=ressource.taux',
    );
    expect(ok.statusCode).toBe(200);
  });

  it('ARX-6 : portée en Coût : chef C PT, chef H Q, chef lecteur et chef K en-tête seul ; leader en Charge : tout', async () => {
    const m = await monde();
    const cout = '?debut=2027-01&affichage=cout&regroupement=projet';
    const c = await sansEffet(ctx, 200, () => get(m.c, cout));
    expect(c.body).toContain('PT · Projet test;1 Conception;Alice;');
    expect(c.body).not.toContain('Projet Q');
    const h = await sansEffet(ctx, 200, () => get(m.h, cout));
    expect(h.body).toContain('Q · Projet Q;1 Support;Erin;');
    expect(h.body).not.toContain('Projet test');
    for (const sans of [m.k, await chefLecteurDePt(ctx, m)]) {
      const r = await sansEffet(ctx, 200, () => get(sans, cout));
      expect(r.body).toBe(fichier([`Projet;Activité;Ressource;${MOIS}`]));
    }
    const l = await sansEffet(ctx, 200, () => get(m.l, REQUETE));
    expect(l.body).toContain('PT · Projet test;1 Conception;Alice;');
    expect(l.body).toContain('Q · Projet Q;1 Support;Erin;');
  });

  it('ARX-7-r1 : colonnes : ordre demandé, taux du jour en Coût, OTP, WBS, équipe ; vide ou absent : aucune', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 200, () =>
      get(
        m.adm,
        '?debut=2027-01&affichage=cout&regroupement=ressource&colonnes=ressource.taux,ressource.equipe,activite.wbs,projet.otp',
      ),
    );
    const l = r.body.replace(BOM, '').split('\r\n');
    expect(l[0]).toBe(
      `Ressource;Projet;Activité;Taux du jour;Équipe;WBS;Code d'imputation;${MOIS}`,
    );
    expect(l[1]).toBe('Alice;;;400;Dev;;;600;1000;700;0;0;0;0;0;0;0;0;0');
    expect(l).toContain('Erin;;;;;;;0;0;0;0;0;0;0;0;0;0;0;0');
    expect(l).toContain('Alice;PT · Projet test;1 Conception;;;1;;600;1000;700;0;0;0;0;0;0;0;0;0');
    for (const q of ['', '&colonnes=']) {
      const v = await get(m.adm, `${REQUETE}${q}`);
      expect(v.statusCode, q).toBe(200);
      expect(v.body.replace(BOM, '').split('\r\n')[0]).toBe(`Projet;Activité;Ressource;${MOIS}`);
    }
  });

  it('ARX-8 : `arrete` : 404 tant qu’aucun arrêté n’existe, 403 avant 404, base inchangée', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 404, () => get(m.adm, `${REQUETE}&arrete=1`));
    expect(r.json()).toEqual({ erreur: 'Introuvable' });
    await sansEffet(ctx, 403, () => get(m.l, `${REQUETE}&arrete=1`));
  });

  it('ARX-9 : l’export n’écrit rien et porte les mêmes paires que GET /api/charge', async () => {
    const m = await monde();
    const fines = (
      await sansEffet(ctx, 200, () => appel(ctx, m.adm).get('/api/charge?debut=2027-01'))
    ).json() as { lignes: unknown[] };
    expect(fines.lignes.length).toBe(7);
    const r = await sansEffet(ctx, 200, () => get(m.adm, REQUETE));
    expect(r.body.replace(BOM, '').trim().split('\r\n')).toHaveLength(1 + 8);
  });
});

export type { TestCtx };
