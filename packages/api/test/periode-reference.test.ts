// Lot periode-1 (D-357) : non-régression de l'exigence centrale (SPEC §12.7 points 28 et 31) : sans `fin`, réponses
// et fichiers inchangés octet pour octet. `periode-avant.json` est la sortie de l'ancien code (avant le lot),
// relevée une fois avec PERIODE_ECRIRE_AVANT=1 ; PER-1 compare les réponses JSON, PEX-5 les fichiers CSV.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  enregistrer,
  mondeArretes,
  J_FEVRIER,
  type MondeMesures,
} from './arretes-helpers.js';

const FICHIER = new URL('./periode-avant.json', import.meta.url);
type Releve = Record<string, { statut: number; entetes: Record<string, string>; corps: string }>;

/** Arrêté lu avec `debut=2026-12` (D-360, ASF-3) : exclu de la comparaison, vérifié par ASF-2 et ASF-3. */
const CLE_SANS_FIGE =
  'adm /api/pilotage/export?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=ressource.disponible,ressource.ecart&arrete=1';

// Révision PEX-5-r3 (D-400, D-271) : le libellé par défaut affiché de « OTP » devient « Code d'imputation » (SPEC §8
// point 10 a) ; dans les fichiers CSV obtenus, l'en-tête est ramené à « OTP » avant la comparaison, le fichier de
// référence `periode-avant.json` est inchangé.
// Révision PEX-5-r4 (D-402, D-271) : le fichier du tableau n'a plus de colonne « Dont non validé » (SPEC §12.7 point 9) ;
// dans le fichier de référence `periode-avant.json`, inchangé, cette colonne est retirée de l'export du tableau avant la
// comparaison.
// Révision PEX-5-r5 (D-403, D-271) : l'export dédié du bilan, `/api/arretes/:id/export`, n'a plus non plus ses colonnes
// « Dont non validé (j) » et « Dont non validé (€) » (décision du porteur du 2026-12-07) : elles sont retirées de la
// référence, en mémoire, avant comparaison, comme pour l'export du tableau ; le JSON est inchangé.
const sansNonValide = (corps: unknown): unknown => {
  if (typeof corps !== 'string') return corps;
  const lignes = corps.split('\r\n');
  const retirees = new Set(
    (lignes[0] ?? '')
      .replace(/^\uFEFF/, '')
      .split(';')
      .flatMap((h, i) => (h.startsWith('Dont non validé') ? [i] : [])),
  );
  if (retirees.size === 0) return corps;
  return lignes
    .map((l) =>
      l
        .split(';')
        .filter((_, i) => !retirees.has(i))
        .join(';'),
    )
    .join('\r\n');
};
const normaliser = (corps: string): string =>
  corps
    .replace(/"cree_le":"[^"]*"/g, '"cree_le":"X"')
    .replace(/Code d'imputation( effectif)?/g, 'OTP$1');

async function relever(
  ctx: TestCtx,
  qui: Acteur | undefined,
  url: string,
): Promise<Releve[string]> {
  const r = await appel(ctx, qui).get(url);
  const entetes: Record<string, string> = {};
  for (const h of ['content-type', 'content-disposition']) {
    if (r.headers[h] !== undefined) entetes[h] = String(r.headers[h]);
  }
  return { statut: r.statusCode, entetes, corps: normaliser(r.body) };
}

const COLONNES_CHARGE =
  'ressource.equipe,ressource.disponible,ressource.ecart,projet.code,projet.otp,mesure.total,mesure.realise,mesure.reste,mesure.terminaison';
const COLONNES_COUT = `ressource.taux,${COLONNES_CHARGE},mesure.vendu,mesure.ecart_terminaison`;

async function releverTout(
  ctx: TestCtx,
  m: MondeMesures,
  arrete: number,
  famille: 'json' | 'csv',
): Promise<Releve> {
  const acteurs: [string, Acteur | undefined][] = [
    ['adm', m.adm],
    ['chef', m.c],
    ['leader', m.l],
    ['ressource', m.alice],
    ['anonyme', undefined],
  ];
  const sortie: Releve = {};
  if (famille === 'json') {
    const urls = [
      '/api/charge?debut=2027-01',
      '/api/charge?debut=2027-01&mesures=oui',
      '/api/charge?debut=2027-03&mesures=oui',
      '/api/charge?debut=2026-12&mesures=oui&equipe=aucune',
      `/api/charge?debut=2027-01&mesures=oui&equipe=${m.dev}`,
      '/api/charge/couts?debut=2027-01',
      '/api/charge/couts?debut=2027-03',
      `/api/charge/couts?debut=2027-01&equipe=${m.dev}`,
      `/api/arretes/${arrete}?debut=2027-01`,
      `/api/arretes/${arrete}?debut=2026-12`,
      `/api/arretes/${arrete}?debut=2027-01&equipe=aucune`,
    ];
    for (const [nom, qui] of acteurs) {
      for (const url of urls) sortie[`${nom} ${url}`] = await relever(ctx, qui, url);
    }
    return sortie;
  }
  const base = (aff: string, reg: string, col: string, arr: string) =>
    `/api/pilotage/export?debut=2027-01&affichage=${aff}&regroupement=${reg}${col}${arr}`;
  for (const [nom, qui] of acteurs.slice(0, 3)) {
    for (const aff of ['charge', 'cout']) {
      for (const reg of ['ressource', 'projet']) {
        for (const col of ['', `&colonnes=${aff === 'cout' ? COLONNES_COUT : COLONNES_CHARGE}`]) {
          for (const arr of ['', `&arrete=${arrete}`]) {
            const url = base(aff, reg, col, arr);
            sortie[`${nom} ${url}`] = await relever(ctx, qui, url);
          }
        }
      }
    }
  }
  const autres = [
    '/api/pilotage/export?debut=2027-03&affichage=charge&regroupement=projet',
    '/api/pilotage/export?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=ressource.disponible,ressource.ecart',
    `/api/pilotage/export?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=ressource.disponible,ressource.ecart&arrete=${arrete}`,
    `/api/arretes/${arrete}/export`,
  ];
  for (const url of autres) sortie[`adm ${url}`] = await relever(ctx, m.adm, url);
  return sortie;
}

describe('Non-régression sans `fin` (SPEC §12.7 points 28 et 31 ; D-357)', () => {
  const ctx = useTestApp(() => J_FEVRIER);

  async function comparer(famille: 'json' | 'csv'): Promise<void> {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const obtenu = await releverTout(ctx, m, a.id, famille);
    if (process.env.PERIODE_ECRIRE_AVANT === '1') {
      let existant: Releve = {};
      try {
        existant = JSON.parse(readFileSync(FICHIER, 'utf8')) as Releve;
      } catch {
        /* premier relevé */
      }
      writeFileSync(FICHIER, `${JSON.stringify({ ...existant, ...obtenu }, null, 1)}\n`);
      return;
    }
    const avant = JSON.parse(readFileSync(FICHIER, 'utf8')) as Releve;
    const cles = Object.keys(avant).filter((k) =>
      famille === 'json'
        ? !k.includes('/api/pilotage/export') && !k.endsWith('/export')
        : k.includes('/export'),
    );
    expect(Object.keys(obtenu).sort()).toEqual(cles.sort());
    expect(cles.length).toBeGreaterThan(famille === 'json' ? 50 : 50);
    // Révision -r1 (D-360) : l'arrêté lu avec un mois de départ avant son premier mois figé (12/2026) n'a plus de
    // disponible pour ce mois ; ce fichier est vérifié par ASF-2 et ASF-3 (seuls les champs de 12/2026 changent).
    // Révision PER-1-r1 (D-376) : `GET /api/arretes/:id` porte désormais la clé `monnaie` (SPEC §8 point 4, ARR-10-r1),
    // ajoutée en dernier ; seule cette clé est retirée du corps obtenu, le fichier de référence est inchangé.
    const sansMonnaie = (corps: unknown): unknown =>
      typeof corps === 'string' ? corps.replace(/,"monnaie":"EUR"\}$/, '}') : corps;
    for (const k of cles) {
      if (k === CLE_SANS_FIGE) continue;
      const o = obtenu[k] as { corps?: unknown } | undefined;
      const lu = o && typeof o === 'object' ? { ...o, corps: sansMonnaie(o.corps) } : o;
      const ref = avant[k] as { corps?: unknown } | undefined;
      const attendu =
        famille === 'csv' && (k.includes('/api/pilotage/export') || k.includes('/export')) && ref
          ? { ...ref, corps: sansNonValide(ref.corps) }
          : ref;
      expect(lu, k).toEqual(attendu);
    }
  }

  it('PER-1-r1 : sans `fin`, les réponses JSON (charge, mesures, coûts, arrêté) sont celles d’avant le lot', async () => {
    await comparer('json');
  });

  // Révision PEX-5-r2 (D-395, D-271) : dans `periode-avant.json`, la ligne « Erin » (paires sur Q seul) est retirée des
  // exports du chef C en Coût « Par ressource » (sans `arrete`), masquage du lot droits-matrice ; cette attente seulement.
  it('PEX-5-r5 : sans `fin`, les fichiers CSV de l’export (Charge, Coût, ressource, projet, colonnes, arrêté) sont ceux d’avant le lot', async () => {
    await comparer('csv');
  });
});
