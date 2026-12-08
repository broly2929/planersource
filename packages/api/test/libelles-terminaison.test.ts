// Lot bilan-libelles (D-402) : quatrième libellé renommable `terminaison` (SPEC §8 « Paramètres (param, D-374) » point 10 b,
// c et f, modifiés par D-402), LIB-16 à LIB-20. Valeur du porteur : « EAC » (2026-12-07). Monde ARC-1 (SPEC §12.7 point 16),
// date du jour J = 20/02/2027 pour les exports.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, mondeArretes } from './arretes-helpers.js';
import { J_DIRECT } from './mesures-helpers.js';
import { creerActeurs, lire, patcher, publique, refusParametres } from './parametres-helpers.js';

const QUATRE = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
};
const entetes = (corps: string): string[] => corps.replace(/^﻿/, '').split('\r\n')[0]!.split(';');
const corpsSansEntete = (corps: string): string => corps.split('\r\n').slice(1).join('\r\n');

describe('Libellé « Terminaison » : API des paramètres (SPEC §8 point 10 b)', () => {
  const ctx = useTestApp(() => '2027-02-15');
  const colonne = async (): Promise<unknown> =>
    (await ctx.pool.query('SELECT libelles FROM parametres WHERE id = 1')).rows[0].libelles;
  const nbHistorique = async (): Promise<number> =>
    (
      await ctx.pool.query(
        "SELECT count(*)::int AS n FROM historique WHERE entite = 'parametres' AND champ = 'libelles'",
      )
    ).rows[0].n;

  it('LIB-16 : sans paramètre enregistré, `terminaison` vaut « Terminaison » parmi quatre libellés ; « EAC » enregistré puis relu ; `null` et le défaut rétablissent ; fusion clé par clé', async () => {
    const { adm } = await creerActeurs(ctx);
    expect(await colonne()).toBeNull();
    expect((await publique(ctx)).json().libelles).toEqual(QUATRE);
    expect((await lire(ctx, adm)).json().libelles).toEqual(QUATRE);

    const r = await patcher(ctx, adm, { libelles: { terminaison: '  EAC ' } });
    expect(r.statusCode, r.body).toBe(200);
    expect(await colonne()).toEqual({ terminaison: 'EAC' });
    expect((await publique(ctx)).json().libelles).toEqual({ ...QUATRE, terminaison: 'EAC' });

    // Fusion clé par clé : un autre libellé ne touche pas `terminaison`.
    await patcher(ctx, adm, { libelles: { reste: 'ETC' } });
    expect(await colonne()).toEqual({ terminaison: 'EAC', reste: 'ETC' });

    // `null` rétablit le défaut de la seule clé ; la valeur égale au défaut est rangée comme absente.
    await patcher(ctx, adm, { libelles: { terminaison: null } });
    expect(await colonne()).toEqual({ reste: 'ETC' });
    await patcher(ctx, adm, { libelles: { terminaison: 'EAC' } });
    await patcher(ctx, adm, { libelles: { terminaison: 'Terminaison' } });
    expect(await colonne()).toEqual({ reste: 'ETC' });
    expect((await publique(ctx)).json().libelles).toEqual({ ...QUATRE, reste: 'ETC' });
  });

  it('LIB-17 : refus de `terminaison` (doublon sans la casse, 41 caractères, U+200B, non-administrateur, sans session) : code attendu, colonne, historique et lecture inchangés', async () => {
    const { adm, chef } = await creerActeurs(ctx);
    await patcher(ctx, adm, { libelles: { reste: 'ETC' } });
    const avant = await colonne();
    const histo = await nbHistorique();
    const publiqueAvant = (await publique(ctx)).json();

    const doublon = { erreur: 'Libellés en double', code: 'libelles_doublon' };
    for (const [nom, libelles] of [
      ['doublon avec reste, sans la casse', { terminaison: 'etc' }],
      ['doublon avec le défaut de realise', { terminaison: 'RÉALISÉ' }],
      ['doublon avec code_imputation', { terminaison: "code d'imputation" }],
    ] as [string, unknown][]) {
      const r = await refusParametres(ctx, 422, () => patcher(ctx, adm, { libelles }), nom);
      expect(r.json(), nom).toEqual(doublon);
    }
    // Un autre libellé ne peut pas non plus prendre la valeur de `terminaison` (défaut compris).
    const r = await refusParametres(ctx, 422, () =>
      patcher(ctx, adm, { libelles: { reste: 'terminaison' } }),
    );
    expect(r.json()).toEqual(doublon);

    for (const [nom, libelles] of [
      ['41 caractères', { terminaison: 'A'.repeat(41) }],
      ['U+200B (Cf)', { terminaison: 'EA​C' }],
      ['LF', { terminaison: 'EA\nC' }],
      ['vide', { terminaison: '   ' }],
    ] as [string, unknown][]) {
      const r2 = await refusParametres(ctx, 400, () => patcher(ctx, adm, { libelles }), nom);
      expect(r2.json(), nom).toEqual({ erreur: 'Données invalides' });
    }
    await refusParametres(ctx, 403, () => patcher(ctx, chef, { libelles: { terminaison: 'EAC' } }));
    await refusParametres(ctx, 401, () =>
      patcher(ctx, undefined, { libelles: { terminaison: 'EAC' } }),
    );

    expect(await colonne()).toEqual(avant);
    expect(await nbHistorique()).toBe(histo);
    expect((await publique(ctx)).json()).toEqual(publiqueAvant);
  });

  it('LIB-18 : un UPDATE direct en SQL d’une `terminaison` de 41 caractères, ou avec LF, est refusé par la base ; 40 caractères acceptés', async () => {
    await creerActeurs(ctx);
    const poser = (json: unknown) =>
      ctx.pool.query('UPDATE parametres SET libelles = $1::jsonb', [JSON.stringify(json)]);
    await poser({ terminaison: 'EAC' });
    for (const mauvais of [
      { terminaison: 'A'.repeat(41) },
      { terminaison: 'A\nB' },
      { terminaison: 'A\rB' },
      { terminaison: '😀'.repeat(41) },
    ]) {
      await expect(poser(mauvais), JSON.stringify(mauvais)).rejects.toThrow(
        /parametres_libelles_valeurs/,
      );
    }
    expect(await colonne()).toEqual({ terminaison: 'EAC' });
    await poser({ terminaison: '😀'.repeat(40) });
    expect(await colonne()).toEqual({ terminaison: '😀'.repeat(40) });
  });
});

describe('Libellé « Terminaison » : en-têtes des exports (SPEC §8 point 10 c et f)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  const COLONNES = 'mesure.terminaison,mesure.vendu,mesure.ecart_terminaison';
  const REQUETE = `debut=2027-01&fin=2027-03&affichage=cout&regroupement=projet&colonnes=${COLONNES}`;

  it('LIB-19 : export du tableau avec « EAC » : en-têtes « EAC » et « Écart à EAC (j) » ; défaut « Terminaison » et « Écart à terminaison (j) » ; lignes inchangées', async () => {
    const m = await mondeArretes(ctx);
    const exporter = async () => {
      const r = await appel(ctx, m.adm).get(`/api/pilotage/export?${REQUETE}`);
      expect(r.statusCode, r.body).toBe(200);
      return r.body;
    };
    const defaut = await exporter();
    expect(entetes(defaut).slice(0, 6)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'Terminaison',
      'Vendu (j)',
      'Écart à terminaison (j)',
    ]);
    const r = await patcher(ctx, m.adm, { libelles: { terminaison: 'EAC' } });
    expect(r.statusCode, r.body).toBe(200);
    const renomme = await exporter();
    expect(entetes(renomme).slice(0, 6)).toEqual([
      'Projet',
      'Activité',
      'Ressource',
      'EAC',
      'Vendu (j)',
      'Écart à EAC (j)',
    ]);
    expect(corpsSansEntete(renomme)).toBe(corpsSansEntete(defaut));
  });

  it('LIB-20 : export dédié d’un bilan avec « EAC » : « EAC (j) », « EAC (€) », « Écart à EAC (j) » ; lignes figées inchangées', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm, 'Bilan');
    const url = `/api/arretes/${a.id}/export`;
    const avant = (await appel(ctx, m.adm).get(url)).body;
    expect(entetes(avant).filter((e) => /erminaison/.test(e))).toEqual([
      'Terminaison (j)',
      'Terminaison (€)',
      'Écart à terminaison (j)',
    ]);
    await patcher(ctx, m.adm, { libelles: { terminaison: 'EAC' } });
    const apres = (await appel(ctx, m.adm).get(url)).body;
    expect(entetes(apres).filter((e) => /EAC/.test(e))).toEqual([
      'EAC (j)',
      'EAC (€)',
      'Écart à EAC (j)',
    ]);
    expect(entetes(apres).some((e) => /erminaison/.test(e))).toBe(false);
    expect(corpsSansEntete(apres)).toBe(corpsSansEntete(avant));
  });
});
