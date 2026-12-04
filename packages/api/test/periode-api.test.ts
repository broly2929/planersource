// Lot periode-1 (D-357) : paramètre `fin` des routes de lecture (SPEC §12.7 points 28 à 30, 38 et 39), PER-2 à PER-9.
// Valeurs attendues recopiées de SPEC §12.7 points 16 et 39 (ARC-1, ARM-3). Date du jour du serveur J = 15/02/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  enregistrer,
  J_FEVRIER,
  mondeArretes,
  sansEffet,
  type MondeMesures,
} from './arretes-helpers.js';

type Objet = Record<string, unknown>;
interface Reponse {
  mois: string[];
  lignes: {
    ressource_id: number;
    element_id: number;
    mois: string;
    reel: number;
    planifie: number;
  }[];
  mesures?: Objet[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  taux_du_jour?: Objet[];
}

const INVALIDE = { erreur: 'Données invalides' };
const FINS_INVALIDES = [
  '&fin=2030-01', // 37 mois
  '&fin=2026-12', // antérieur à `debut`
  '&fin=2027-13',
  '&fin=2027-1',
  '&fin=',
  '&fin=2027-02&fin=2027-03',
  '&fin=2027-01%0d%0aX:1',
];

/** Mois consécutifs de `premier` à `dernier` (valeurs littérales attendues, écrites à la main dans les cas). */
const consecutifs = (mois: string[]): boolean =>
  mois.every((m, i) => {
    if (i === 0) return true;
    const [a0, m0] = mois[i - 1]!.split('-').map(Number) as [number, number];
    const t = a0 * 12 + m0;
    return m === `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
  });

describe('Paramètre `fin` des routes de lecture (SPEC §12.7 points 28 à 30)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => mondeArretes(ctx);
  const get = (qui: Acteur | undefined, url: string) => appel(ctx, qui).get(url);

  it('PER-2 : `fin` sur 36 mois (et sur 24 mois) : `mois` de 2027-01 à 2029-12 ; charge, mesures et coûts', async () => {
    const m = await monde();
    for (const url of [
      '/api/charge?debut=2027-01&fin=2029-12',
      '/api/charge?debut=2027-01&fin=2029-12&mesures=oui',
      '/api/charge/couts?debut=2027-01&fin=2029-12',
    ]) {
      const r = await sansEffet(ctx, 200, () => get(m.adm, url), url);
      const j = r.json() as Reponse;
      expect(j.mois).toHaveLength(36);
      expect(j.mois[0]).toBe('2027-01');
      expect(j.mois[35]).toBe('2029-12');
      expect(consecutifs(j.mois)).toBe(true);
      // Les lignes de charge sont celles de la période : toutes leurs dates dans `mois`.
      expect(j.lignes.every((l) => j.mois.includes(l.mois))).toBe(true);
      expect(j.lignes.length).toBeGreaterThan(0);
    }
    const fines = (await get(m.adm, '/api/charge?debut=2027-01&fin=2029-12').then((r) =>
      r.json(),
    )) as Reponse;
    // Disponible : une valeur par ressource et par mois de la période.
    const ressources = new Set(fines.disponibles.map((d) => d.ressource_id));
    expect(fines.disponibles).toHaveLength(ressources.size * 36);
    const vingt = (await get(m.adm, '/api/charge?debut=2027-01&fin=2028-12').then((r) =>
      r.json(),
    )) as Reponse;
    expect(vingt.mois).toHaveLength(24);
    expect(vingt.mois[23]).toBe('2028-12');
    // Le leader métier lit la charge sur 36 mois.
    const l = await sansEffet(ctx, 200, () => get(m.l, '/api/charge?debut=2027-01&fin=2029-12'));
    expect((l.json() as Reponse).mois).toHaveLength(36);
  });

  it('PER-3 : `fin` refusée (37 mois, antérieur, mal formé, vide, répété, borne 2099) : 400 partout, base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const routes = [
      '/api/charge?debut=2027-01',
      '/api/charge?debut=2027-01&mesures=oui',
      '/api/charge/couts?debut=2027-01',
      `/api/arretes/${a.id}?debut=2027-01`,
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet',
      `/api/pilotage/export?debut=2027-01&affichage=cout&regroupement=ressource&arrete=${a.id}`,
    ];
    for (const route of routes) {
      for (const fin of FINS_INVALIDES) {
        const r = await sansEffet(ctx, 400, () => get(m.adm, `${route}${fin}`), `${route}${fin}`);
        expect(r.json()).toEqual(INVALIDE);
        expect(r.headers['content-disposition']).toBeUndefined();
      }
      const bornes = route.replace('debut=2027-01', 'debut=2099-01');
      const r = await sansEffet(ctx, 400, () => get(m.adm, `${bornes}&fin=2100-01`), bornes);
      expect(r.json()).toEqual(INVALIDE);
    }
  });

  it('PER-4 : période d’un mois : `mois` = [2027-03], paires A1 × Alice et A2 × Dave seules ; bornes 2099', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 200, () =>
      get(m.adm, '/api/charge?debut=2027-03&fin=2027-03&mesures=oui'),
    );
    const j = r.json() as Reponse;
    expect(j.mois).toEqual(['2027-03']);
    const paires = (l: { ressource_id: number; element_id: number }[]) =>
      l.map((x) => `${x.ressource_id}:${x.element_id}`).sort();
    const attendues = [`${m.alice.id}:${m.a1.id}`, `${m.dave.id}:${m.a2.id}`].sort();
    expect(paires(j.lignes)).toEqual(attendues);
    expect(paires(j.mesures as { ressource_id: number; element_id: number }[])).toEqual(attendues);
    expect(j.disponibles.every((d) => d.mois === '2027-03')).toBe(true);
    const fin = await sansEffet(ctx, 200, () =>
      get(m.adm, '/api/charge?debut=2099-12&fin=2099-12'),
    );
    expect((fin.json() as Reponse).mois).toEqual(['2099-12']);
    const haut = await sansEffet(ctx, 200, () =>
      get(m.adm, '/api/charge?debut=2099-01&fin=2099-12'),
    );
    expect((haut.json() as Reponse).mois).toHaveLength(12);
    await sansEffet(ctx, 400, () => get(m.adm, '/api/charge?debut=2099-11&fin=2100-01'));
    const bas = await sansEffet(ctx, 200, () =>
      get(m.adm, '/api/charge?debut=2000-01&fin=2000-01'),
    );
    expect((bas.json() as Reponse).mois).toEqual(['2000-01']);
    await sansEffet(ctx, 400, () => get(m.adm, '/api/charge?debut=1999-12&fin=2000-01'));
  });

  it('PER-5 : ordre des refus inchangé : 401, puis 403, avant 400 ; base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    // 401 sans session, `fin` invalide ou non.
    for (const url of [
      '/api/charge?debut=2027-01&fin=2026-12',
      '/api/charge/couts?debut=2027-01&fin=2026-12',
      `/api/arretes/${a.id}?debut=2027-01&fin=2026-12`,
      '/api/pilotage/export?debut=2027-01&fin=2026-12&affichage=charge&regroupement=projet',
    ]) {
      await sansEffet(ctx, 401, () => get(undefined, url), url);
    }
    // 403 avant 400 : leader métier sur `/couts` ; ressource sur `/charge` ; leader métier sur `arrete` et Coût.
    const refus: [Acteur, string][] = [
      [m.l, '/api/charge/couts?debut=2027-01&fin=2026-12'],
      [m.alice, '/api/charge?debut=2027-01&fin=2026-12'],
      [m.alice, '/api/charge?debut=2027-01&fin=2026-12&mesures=oui'],
      [m.alice, '/api/charge/couts?debut=2027-01&fin=2026-12'],
      [m.l, `/api/arretes/${a.id}?debut=2027-01&fin=2026-12`],
      [m.alice, `/api/arretes/${a.id}?debut=2027-01&fin=2026-12`],
      [
        m.l,
        `/api/pilotage/export?debut=2027-01&fin=2026-12&affichage=charge&regroupement=projet&arrete=${a.id}`,
      ],
      [m.l, '/api/pilotage/export?debut=2027-01&fin=2026-12&affichage=cout&regroupement=projet'],
      [
        m.alice,
        '/api/pilotage/export?debut=2027-01&fin=2026-12&affichage=charge&regroupement=projet',
      ],
    ];
    for (const [qui, url] of refus) {
      const r = await sansEffet(ctx, 403, () => get(qui, url), url);
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    // Le leader métier lit la charge : `fin` invalide y donne 400, non 403.
    await sansEffet(ctx, 400, () => get(m.l, '/api/charge?debut=2027-01&fin=2026-12'));
  });

  it('PER-6 : `fin` = `debut` + 11 : réponse JSON identique, octet pour octet, à celle sans `fin`', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    for (const base of [
      '/api/charge?debut=2027-01',
      '/api/charge?debut=2027-01&mesures=oui',
      `/api/charge?debut=2027-01&mesures=oui&equipe=${m.dev}`,
      '/api/charge/couts?debut=2027-01',
      `/api/arretes/${a.id}?debut=2027-01`,
      `/api/arretes/${a.id}?debut=2026-12`,
    ]) {
      const [aa, mm] = base
        .match(/debut=(\d{4})-(\d{2})/)!
        .slice(1)
        .map(Number) as [number, number];
      const t = aa * 12 + mm - 1 + 11;
      const fin = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
      const sans = await get(m.adm, base);
      const avec = await get(m.adm, `${base}&fin=${fin}`);
      expect(avec.statusCode, base).toBe(200);
      expect(avec.body, base).toBe(sans.body);
    }
  });

  it('PER-7 : mesures sur toute la vie, inchangées par `fin` (ARC-1) ; coûts fins : mesures et taux du jour inchangés', async () => {
    const m = await monde();
    const refCharge = (await get(m.adm, '/api/charge?debut=2027-01&mesures=oui').then((r) =>
      r.json(),
    )) as Reponse;
    const refCouts = (await get(m.adm, '/api/charge/couts?debut=2027-01').then((r) =>
      r.json(),
    )) as Reponse;
    const parPaire = (l: Objet[]) =>
      new Map(l.map((x) => [`${x.ressource_id}:${x.element_id}`, x] as const));
    for (const [fenetre, n] of [
      ['debut=2027-03&fin=2027-03', 1],
      ['debut=2027-03&fin=2027-06', 4],
      ['debut=2027-01&fin=2029-12', 36],
    ] as const) {
      const c = (await get(m.adm, `/api/charge?${fenetre}&mesures=oui`).then((r) =>
        r.json(),
      )) as Reponse;
      expect(c.mois, fenetre).toHaveLength(n);
      const attendu = parPaire(refCharge.mesures!);
      expect(c.mesures!.length).toBeGreaterThan(0);
      for (const [cle, x] of parPaire(c.mesures!))
        expect(x, `${fenetre} ${cle}`).toEqual(attendu.get(cle));
      const k = (await get(m.adm, `/api/charge/couts?${fenetre}`).then((r) => r.json())) as Reponse;
      const attenduK = parPaire(refCouts.mesures!);
      for (const [cle, x] of parPaire(k.mesures!))
        expect(x, `${fenetre} ${cle}`).toEqual(attenduK.get(cle));
      for (const t of k.taux_du_jour!) {
        expect(refCouts.taux_du_jour).toContainEqual(t);
      }
    }
    // Valeurs de ARC-1 sur la période d'un mois (03/2027) : A1 × Alice et A2 × Dave.
    const mars = (await get(m.adm, '/api/charge?debut=2027-03&fin=2027-03&mesures=oui').then((r) =>
      r.json(),
    )) as Reponse;
    const alice = mars.mesures!.find((x) => x.ressource_id === m.alice.id)!;
    expect(alice).toMatchObject({
      realise: 2,
      realise_non_valide: 1,
      reste: 2.5,
      terminaison: 4.5,
    });
    const marsK = (await get(m.adm, '/api/charge/couts?debut=2027-03&fin=2027-03').then((r) =>
      r.json(),
    )) as Reponse;
    const aliceK = marsK.mesures!.find((x) => x.ressource_id === m.alice.id)!;
    expect(aliceK).toMatchObject({
      realise: 1000,
      realise_non_valide: 400,
      reste: 1300,
      terminaison: 2300,
    });
  });

  it('PER-8 : arrêté de ARC-1 lu sur une période : lignes figées, `disponibles` des seuls mois figés, jamais recalculés', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const court = (await sansEffet(ctx, 200, () =>
      get(m.adm, `/api/arretes/${a.id}?debut=2026-12&fin=2027-02`),
    ).then((r) => r.json())) as Reponse;
    expect(court.mois).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(court.lignes.every((l) => court.mois.includes(l.mois))).toBe(true);
    const alice = court.disponibles.filter((d) => d.ressource_id === m.alice.id);
    expect(alice.map((d) => [d.mois, d.disponible])).toEqual([
      ['2027-01', 21],
      ['2027-02', 20],
    ]);
    // Les lignes sont celles du même arrêté lu sur 12 mois, restreintes aux mois de la période.
    const douze = (await get(m.adm, `/api/arretes/${a.id}?debut=2026-12`).then((r) =>
      r.json(),
    )) as Reponse;
    expect(court.lignes).toEqual(douze.lignes.filter((l) => court.mois.includes(l.mois)));
    // Au-delà des mois figés : pas de disponible recalculé.
    const long = (await get(m.adm, `/api/arretes/${a.id}?debut=2027-01&fin=2028-12`).then((r) =>
      r.json(),
    )) as Reponse;
    expect(long.mois).toHaveLength(24);
    expect(long.disponibles.every((d) => d.mois >= '2027-01' && d.mois <= '2027-12')).toBe(true);
    expect(long.disponibles.filter((d) => d.ressource_id === m.alice.id)).toHaveLength(12);
    expect(long.lignes).toEqual(douze.lignes.filter((l) => l.mois >= '2027-01'));
  });

  it('PER-9 : `GET /api/arretes/:id/export` : `fin` sans effet (valide, invalide, répétée) : même fichier, même nom', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const sans = await sansEffet(ctx, 200, () => get(m.adm, `/api/arretes/${a.id}/export`));
    for (const q of [
      '?fin=2027-07',
      '?fin=2026-12',
      '?fin=',
      '?fin=2027-01&fin=2027-02',
      '?debut=2027-01&fin=x',
    ]) {
      const r = await sansEffet(ctx, 200, () => get(m.adm, `/api/arretes/${a.id}/export${q}`), q);
      expect(r.body, q).toBe(sans.body);
      expect(r.headers['content-disposition'], q).toBe(sans.headers['content-disposition']);
    }
  });
});
