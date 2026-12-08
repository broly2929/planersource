// Lot securite-6 (D-413 (3)), SEC-118 : aucune réponse de l'API à montants dans le cache d'un navigateur. CCH-1 à CCH-3.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, enregistrer, J_FEVRIER, mondeArretes } from './arretes-helpers.js';
import { envoyerLogo, png, version } from './parametres-helpers.js';

describe('Cache-Control des réponses de /api (SEC-118)', () => {
  const ctx = useTestApp(() => J_FEVRIER);

  async function reponsesAMontants(m: Awaited<ReturnType<typeof mondeArretes>>) {
    const a = await enregistrer(ctx, m.adm);
    const get = (url: string) => appel(ctx, m.adm).get(url);
    return {
      'export des coûts': await get(`/api/projets/${m.pt.id}/couts/export`),
      gantt: await get(`/api/projets/${m.pt.id}/gantt`),
      'plan de charge': await get('/api/charge?debut=2027-01'),
      'mesures du Pilotage': await get('/api/charge?debut=2027-01&mesures=oui'),
      'coûts fins': await get('/api/charge/couts?debut=2027-01'),
      'export du Pilotage': await get(
        '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet',
      ),
      'liste des bilans': await get('/api/arretes'),
      bilan: await get(`/api/arretes/${a.id}?debut=2027-01`),
    };
  }

  it('CCH-1 : coûts, Gantt, plan de charge, mesures et coûts fins portent no-store', async () => {
    const m = await mondeArretes(ctx);
    for (const [nom, r] of Object.entries(await reponsesAMontants(m))) {
      expect(r.statusCode, `${nom} : ${r.statusCode} ${r.body.slice(0, 100)}`).toBeLessThan(300);
      expect(r.headers['cache-control'], nom).toBe('no-store');
    }
  });

  it('CCH-2 : logo versionné et paramètres publics gardent leur règle ; une erreur porte no-store', async () => {
    const m = await mondeArretes(ctx);
    const octets = png(300);
    const envoi = await envoyerLogo(ctx, m.adm, 'clair', octets);
    expect(envoi.statusCode, envoi.body.slice(0, 120)).toBe(200);
    const publics = await ctx.app.inject({ method: 'GET', url: '/api/parametres/public' });
    expect(publics.headers['cache-control']).toBe('no-cache');
    const logo = await ctx.app.inject({
      method: 'GET',
      url: `/api/parametres/logo/clair?v=${version(octets)}`,
    });
    expect(logo.statusCode).toBe(200);
    expect(logo.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const sansSession = await ctx.app.inject({ method: 'GET', url: '/api/projets' });
    expect(sansSession.statusCode).toBe(401);
    expect(sansSession.headers['cache-control']).toBe('no-store');
    const absent = await appel(ctx, m.adm).get('/api/projets/999999/gantt');
    expect(absent.statusCode).toBe(404);
    expect(absent.headers['cache-control']).toBe('no-store');
  });

  it('CCH-3 : une seule règle de cache par réponse, jamais deux valeurs cumulées', async () => {
    const m = await mondeArretes(ctx);
    const REGLES = ['no-store', 'no-cache', 'public, max-age=31536000, immutable'];
    const reponses = Object.values(await reponsesAMontants(m));
    reponses.push(await ctx.app.inject({ method: 'GET', url: '/api/parametres/public' }));
    reponses.push(await ctx.app.inject({ method: 'GET', url: '/api/projets' }));
    for (const r of reponses) {
      const valeur = r.headers['cache-control'];
      expect(typeof valeur).toBe('string');
      expect(REGLES).toContain(valeur);
    }
  });
});
