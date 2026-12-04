// Lot dette-3a (D-360) : arrêté lu sans `fin`, mois de la période sans disponible figé (SPEC §12.7 points 11, 13 et
// 30). ASF-1 à ASF-3. Valeurs recopiées de PEX-3 et PEX-8 (ARC-1, ARC-6) et de la sortie d'avant le lot
// (`periode-avant.json`, D-357).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, J_FEVRIER, mondeArretes, sansEffet } from './arretes-helpers.js';

const COLONNES_DISPO = 'ressource.disponible,ressource.ecart';
const CLE_AVANT = `adm /api/pilotage/export?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=1`;

describe('Arrêté lu sans `fin` : mois sans disponible figé (SPEC §12.7 point 30, D-360)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const url = (id: number) =>
    `/api/pilotage/export?debut=2026-12&affichage=charge&regroupement=ressource&colonnes=${COLONNES_DISPO}&arrete=${id}`;

  it('ASF-1 : `GET /api/arretes/:id?debut=2026-12` sans `fin` : `disponibles` ne porte que les mois figés, valeurs inchangées', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () =>
      appel(ctx, m.adm).get(`/api/arretes/${a.id}?debut=2026-12`),
    );
    const j = r.json() as {
      mois: string[];
      disponibles: { ressource_id: number; mois: string; disponible: number }[];
    };
    expect(j.mois[0]).toBe('2026-12');
    expect(j.disponibles.some((d) => d.mois === '2026-12')).toBe(false);
    const alice = j.disponibles.filter((d) => d.ressource_id === m.alice.id);
    expect(alice.map((d) => d.mois)).toEqual(
      ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map((x) => `2027-${x}`),
    );
    expect(alice.slice(0, 6).map((d) => d.disponible)).toEqual([21, 20, 23, 22, 21, 22]);
  });

  it('ASF-2 : export avec `arrete`, `debut=2026-12` sans `fin` : 12/2026 vide dans « Disponible » et « Écart », colonnes vides', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () => appel(ctx, m.adm).get(url(a.id)));
    const lignes = r.body.split('\r\n');
    expect(lignes[0]).toContain(';Disponible (12 mois);Écart (12 mois);12/2026;01/2027;');
    for (const nom of ['Alice', 'Dave', 'Erin']) {
      const racine = lignes.find((l) => l.startsWith(`${nom};;;`))!.split(';');
      expect(racine.slice(3, 5), nom).toEqual(['', '']);
    }
    expect(r.body).toContain('Alice;Disponible;;;;;21;20;23;22;21;22;22;22;22;21;22\r\n');
    expect(r.body).toContain('Alice;Écart;;;;;20;17,5;22;22;21;22;22;22;22;21;22\r\n');
    expect(r.body).toContain('Dave;Disponible;;;;;21;20;23;22;21;22;22;22;22;21;22\r\n');
    expect(r.body).toContain('Dave;Écart;;;;;19;20;22;22;21;22;21;22;22;21;22\r\n');
    expect(r.body).toContain('Erin;Disponible;;;;;21;20;23;22;21;22;22;22;22;21;22\r\n');
    expect(r.body).toContain('Erin;Écart;;;;;21;19;23;22;21;22;22;22;22;21;22\r\n');
  });

  it('ASF-3 : le fichier ne diffère de la sortie d’avant le lot que par les champs vides de 12/2026 (mois figés inchangés)', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 200, () => appel(ctx, m.adm).get(url(a.id)));
    const avant = (
      JSON.parse(readFileSync(new URL('./periode-avant.json', import.meta.url), 'utf8')) as Record<
        string,
        { corps: string; entetes: Record<string, string> }
      >
    )[CLE_AVANT]!;
    expect(r.headers['content-disposition']).toBe(avant.entetes['content-disposition']);
    const apres = r.body.split('\r\n');
    const ancien = avant.corps.split('\r\n');
    expect(apres).toHaveLength(ancien.length);
    let changes = 0;
    ancien.forEach((ligne, i) => {
      const x = ligne.split(';');
      const y = apres[i]!.split(';');
      expect(y).toHaveLength(x.length);
      const calcul = x[1] === 'Disponible' || x[1] === 'Écart';
      const racine = x[1] === '' && x[2] === '' && i > 0 && x[0] !== '';
      x.forEach((champ, k) => {
        const vide = (calcul && k === 5) || (racine && (k === 3 || k === 4));
        if (vide) {
          expect(y[k], `ligne ${i} champ ${k}`).toBe('');
          changes += 1;
        } else {
          expect(y[k], `ligne ${i} champ ${k}`).toBe(champ);
        }
      });
    });
    // 3 ressources : 2 colonnes + 2 lignes d'un mois.
    expect(changes).toBe(3 * 4);
  });
});
