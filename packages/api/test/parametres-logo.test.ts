// Lot param-1 (D-376) : logo personnalisé (SPEC §8 « Paramètres (param, D-374) » points 0, 2 et 3), LGO-1 à LGO-12.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  creerActeurs,
  envoyerLogo,
  jpeg,
  lecturesParametres,
  lire,
  patcher,
  png,
  publique,
  refusParametres,
  retirer,
  version,
  webp,
} from './parametres-helpers.js';

describe('Logo (SPEC §8 point 3)', () => {
  const ctx = useTestApp(() => '2027-02-15');
  const lireLogo = (variante: string, v?: string) =>
    ctx.app.inject({
      method: 'GET',
      url: `/api/parametres/logo/${variante}${v === undefined ? '' : `?v=${v}`}`,
    });

  it('LGO-1 : PUT du logo clair (PNG) : adresse versionnée, lecture sans session, octets et en-têtes', async () => {
    const { adm } = await creerActeurs(ctx);
    const octets = png(300);
    const v = version(octets);
    expect(v).toMatch(/^[0-9a-f]{16}$/);
    const r = await envoyerLogo(ctx, adm, 'clair', octets);
    expect(r.statusCode).toBe(200);
    expect(r.json().logo).toEqual({ clair: `/api/parametres/logo/clair?v=${v}`, sombre: null });
    const g = await lireLogo('clair', v);
    expect(g.statusCode).toBe(200);
    expect(g.rawPayload.equals(octets)).toBe(true);
    expect(g.headers['content-type']).toBe('image/png');
    expect(g.headers['x-content-type-options']).toBe('nosniff');
    expect(g.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('LGO-2 : JPEG et WebP reconnus par la signature, Content-Type fixé par le serveur', async () => {
    const { adm } = await creerActeurs(ctx);
    const j = jpeg(300);
    const w = webp(300);
    expect((await envoyerLogo(ctx, adm, 'clair', j)).statusCode).toBe(200);
    expect((await envoyerLogo(ctx, adm, 'sombre', w)).statusCode).toBe(200);
    const gj = await lireLogo('clair', version(j));
    expect(gj.headers['content-type']).toBe('image/jpeg');
    expect(gj.rawPayload.equals(j)).toBe(true);
    const gw = await lireLogo('sombre', version(w));
    expect(gw.headers['content-type']).toBe('image/webp');
    expect(gw.rawPayload.equals(w)).toBe(true);
  });

  it('LGO-3 : SVG, GIF, texte, signature tronquée, RIFF sans WEBP : 422 logo_format, état inchangé', async () => {
    const { adm } = await creerActeurs(ctx);
    await envoyerLogo(ctx, adm, 'clair', png(300));
    const faux: [string, Buffer][] = [
      ['svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')],
      ['gif', Buffer.from('GIF89a\u0001\u0000\u0001\u0000', 'latin1')],
      ['texte', Buffer.from('bonjour, ceci n’est pas une image')],
      ['png tronqué', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a])],
      ['jpeg tronqué', Buffer.from([0xff, 0xd8])],
      [
        'riff sans webp',
        Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]),
      ],
    ];
    for (const [nom, octets] of faux) {
      for (const variante of ['clair', 'sombre'] as const) {
        const r = await refusParametres(
          ctx,
          422,
          () => envoyerLogo(ctx, adm, variante, octets),
          `${nom} ${variante}`,
        );
        expect(r.json()).toEqual({ erreur: 'Format de logo refusé', code: 'logo_format' });
      }
    }
  });

  it('LGO-4 : 512 000 octets acceptés ; 512 001 : 413 logo_trop_lourd, état inchangé ; limite des seuls PUT du logo', async () => {
    const { adm } = await creerActeurs(ctx);
    expect((await envoyerLogo(ctx, adm, 'clair', png(512_000))).statusCode).toBe(200);
    const r = await refusParametres(
      ctx,
      413,
      () => envoyerLogo(ctx, adm, 'clair', png(512_001, 2)),
      '512 001',
    );
    expect(r.json()).toEqual({ erreur: 'Fichier trop volumineux', code: 'logo_trop_lourd' });
    // Le PATCH n'a pas cette limite : 600 000 octets de JSON valide en forme → 400 (donnée invalide), pas 413.
    const gros = await patcher(ctx, adm, { nom_organisation: 'x'.repeat(600_000) });
    expect(gros.statusCode).toBe(400);
  });

  it('LGO-5 : corps vide : 400, état inchangé', async () => {
    const { adm } = await creerActeurs(ctx);
    await refusParametres(ctx, 400, () => envoyerLogo(ctx, adm, 'clair', Buffer.alloc(0)), 'vide');
  });

  it('LGO-6 : variante sombre sans claire : 422 logo_clair_requis, état inchangé ; avec claire : accepté', async () => {
    const { adm } = await creerActeurs(ctx);
    const r = await refusParametres(
      ctx,
      422,
      () => envoyerLogo(ctx, adm, 'sombre', png(300)),
      'sombre seule',
    );
    expect(r.json()).toEqual({ erreur: 'Logo clair requis', code: 'logo_clair_requis' });
    await envoyerLogo(ctx, adm, 'clair', png(300));
    expect((await envoyerLogo(ctx, adm, 'sombre', png(301, 2))).statusCode).toBe(200);
  });

  it('LGO-7 : variante absente, v absent ou périmé : 404 ; remplacement : ancienne adresse 404', async () => {
    const { adm } = await creerActeurs(ctx);
    expect((await lireLogo('clair', '0123456789abcdef')).statusCode).toBe(404);
    const a = png(300, 1);
    const b = png(300, 2);
    await envoyerLogo(ctx, adm, 'clair', a);
    expect((await lireLogo('clair')).statusCode).toBe(404);
    expect((await lireLogo('clair', '0123456789abcdef')).statusCode).toBe(404);
    expect((await lireLogo('sombre', version(a))).statusCode).toBe(404);
    expect((await lireLogo('autre', version(a))).statusCode).toBe(404);
    expect((await lireLogo('clair', version(a))).statusCode).toBe(200);
    await envoyerLogo(ctx, adm, 'clair', b);
    expect((await lireLogo('clair', version(a))).statusCode).toBe(404);
    expect((await lireLogo('clair', version(b))).statusCode).toBe(200);
  });

  it('LGO-8 : DELETE de la sombre ; DELETE des deux', async () => {
    const { adm } = await creerActeurs(ctx);
    const a = png(300, 1);
    const b = png(300, 2);
    await envoyerLogo(ctx, adm, 'clair', a);
    await envoyerLogo(ctx, adm, 'sombre', b);
    const r = await retirer(ctx, adm, '/api/parametres/logo/sombre');
    expect(r.statusCode).toBe(200);
    expect(r.json().logo).toEqual({
      clair: `/api/parametres/logo/clair?v=${version(a)}`,
      sombre: null,
    });
    expect((await lireLogo('sombre', version(b))).statusCode).toBe(404);
    await envoyerLogo(ctx, adm, 'sombre', b);
    const t = await retirer(ctx, adm, '/api/parametres/logo');
    expect(t.statusCode).toBe(200);
    expect(t.json().logo).toEqual({ clair: null, sombre: null });
    expect((await publique(ctx)).json().logo).toEqual({ clair: null, sombre: null });
    expect((await lireLogo('clair', version(a))).statusCode).toBe(404);
    const { rows } = await ctx.pool.query('SELECT logo_clair, logo_sombre FROM parametres');
    expect(rows).toEqual([{ logo_clair: null, logo_sombre: null }]);
  });

  it('LGO-9 : PUT et DELETE : 401 puis 403 avant tout examen du corps, état inchangé', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    await envoyerLogo(ctx, adm, 'clair', png(300));
    const routes = async (qui: typeof adm | undefined, statut: number) => {
      for (const variante of ['clair', 'sombre'] as const) {
        await refusParametres(
          ctx,
          statut,
          () => envoyerLogo(ctx, qui, variante, Buffer.from('pas une image')),
          `PUT ${variante}`,
        );
      }
      await refusParametres(
        ctx,
        statut,
        () => retirer(ctx, qui, '/api/parametres/logo/sombre'),
        'DELETE sombre',
      );
      await refusParametres(
        ctx,
        statut,
        () => retirer(ctx, qui, '/api/parametres/logo'),
        'DELETE logo',
      );
    };
    await routes(undefined, 401);
    await routes(chef, 403);
    await routes(res, 403);
  });

  it('LGO-13 : PUT du logo : session et rôle contrôlés avant la lecture du corps (600 000 octets, ou type refusé) ; état inchangé', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    await envoyerLogo(ctx, adm, 'clair', png(300));
    const gros = Buffer.alloc(600_000, 1);
    const autreType = (qui: typeof adm | undefined, variante: 'clair' | 'sombre') =>
      ctx.app.inject({
        method: 'PUT',
        url: `/api/parametres/logo/${variante}`,
        headers: { 'content-type': 'image/png', ...(qui ? { cookie: qui.cookie } : {}) },
        payload: 'pas du binaire',
      });
    for (const variante of ['clair', 'sombre'] as const) {
      const r = await refusParametres(
        ctx,
        401,
        () => envoyerLogo(ctx, undefined, variante, gros),
        `anonyme ${variante} 600 000 octets`,
      );
      expect(r.json()).toEqual({ erreur: 'Non authentifié' });
      await refusParametres(
        ctx,
        401,
        () => autreType(undefined, variante),
        `anonyme ${variante} 415`,
      );
      for (const qui of [chef, res]) {
        const r403 = await refusParametres(
          ctx,
          403,
          () => envoyerLogo(ctx, qui, variante, gros),
          `non administrateur ${variante} 600 000 octets`,
        );
        expect(r403.json()).toEqual({ erreur: 'Interdit' });
        await refusParametres(
          ctx,
          403,
          () => autreType(qui, variante),
          `non administrateur ${variante} 415`,
        );
      }
    }
    // L'administrateur garde 413 puis 415 (après le contrôle d'accès).
    expect((await envoyerLogo(ctx, adm, 'clair', gros)).statusCode).toBe(413);
    expect((await autreType(adm, 'clair')).statusCode).toBe(415);
  });

  it('LGO-14 : administrateur qui doit changer son mot de passe : 403 « Changement de mot de passe requis » avant la lecture du corps (600 000 octets, ou type refusé) ; base inchangée', async () => {
    const { adm } = await creerActeurs(ctx);
    await envoyerLogo(ctx, adm, 'clair', png(300));
    await ctx.pool.query('UPDATE utilisateur SET doit_changer_mot_de_passe = true WHERE id = $1', [
      adm.id,
    ]);
    const gros = Buffer.alloc(600_000, 1);
    for (const variante of ['clair', 'sombre'] as const) {
      const r = await refusParametres(
        ctx,
        403,
        () => envoyerLogo(ctx, adm, variante, gros),
        `${variante} 600 000 octets`,
      );
      expect(r.json()).toEqual({ erreur: 'Changement de mot de passe requis' });
      const r415 = await refusParametres(
        ctx,
        403,
        () =>
          ctx.app.inject({
            method: 'PUT',
            url: `/api/parametres/logo/${variante}`,
            headers: { 'content-type': 'image/png', cookie: adm.cookie },
            payload: 'pas du binaire',
          }),
        `${variante} 415`,
      );
      expect(r415.json()).toEqual({ erreur: 'Changement de mot de passe requis' });
    }
  });

  it('LGO-10 : historique du logo : version seulement, jamais le fichier ; renvoi identique non historisé', async () => {
    const { adm } = await creerActeurs(ctx);
    const a = png(300, 1);
    await envoyerLogo(ctx, adm, 'clair', a);
    await envoyerLogo(ctx, adm, 'clair', a);
    const h = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    const e = h.json() as { champ: string; ancienne_valeur: unknown; nouvelle_valeur: unknown }[];
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      champ: 'logo_clair',
      ancienne_valeur: null,
      nouvelle_valeur: version(a),
    });
    const b = png(300, 2);
    await envoyerLogo(ctx, adm, 'clair', b);
    await retirer(ctx, adm, '/api/parametres/logo');
    const h2 = (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/historique?entite=parametres',
        headers: { cookie: adm.cookie },
      })
    ).json() as { champ: string; ancienne_valeur: unknown; nouvelle_valeur: unknown }[];
    expect(h2).toHaveLength(3);
    expect(h2[0]).toMatchObject({
      champ: 'logo_clair',
      ancienne_valeur: version(b),
      nouvelle_valeur: null,
    });
    expect(JSON.stringify(h2)).not.toContain(a.toString('base64').slice(0, 20));
  });

  it('LGO-11 : lecture du logo servie du cache : aucune requête sur `parametres` après la première lecture', async () => {
    const { adm } = await creerActeurs(ctx);
    const a = png(300, 1);
    await envoyerLogo(ctx, adm, 'clair', a);
    expect((await publique(ctx)).statusCode).toBe(200); // cache chaud après l'écriture
    const lectures = await lecturesParametres(async () => {
      for (let i = 0; i < 3; i++)
        expect((await lireLogo('clair', version(a))).statusCode).toBe(200);
      expect((await lireLogo('clair', '0123456789abcdef')).statusCode).toBe(404);
    });
    expect(lectures).toBe(0);
  });

  it('LGO-12 : public et GET /api/parametres : adresses des variantes après envoi', async () => {
    const { adm } = await creerActeurs(ctx);
    const a = png(300, 1);
    const b = jpeg(300, 2);
    await envoyerLogo(ctx, adm, 'clair', a);
    await envoyerLogo(ctx, adm, 'sombre', b);
    const attendu = {
      clair: `/api/parametres/logo/clair?v=${version(a)}`,
      sombre: `/api/parametres/logo/sombre?v=${version(b)}`,
    };
    expect((await publique(ctx)).json().logo).toEqual(attendu);
    expect((await lire(ctx, adm)).json().logo).toEqual(attendu);
  });
});
