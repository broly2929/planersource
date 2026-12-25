// Lot projet-code-mode (D-524) : code facultatif à la création (SPEC §11.1 bis), PCO-1 à PCO-3.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, corps, creerActeur, creerProjet, type Acteur, type Corps } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';

describe('Code facultatif à la création (SPEC §11.1 bis)', () => {
  const ctx = useTestApp();
  const admin = () => creerActeur(ctx, 'admin@example.test', 'administrateur');
  const cree = async (par: Acteur, adresse: string, c: Corps): Promise<Corps> => {
    const r = await appel(ctx, par).post(adresse, { date_debut: '2027-01-04', ...c });
    expect(r.statusCode, r.body).toBe(201);
    return corps(r);
  };

  it('PCO-1 : code tiré du nom, suffixes ; code vide refusé, base inchangée', async () => {
    const a = await admin();
    const cas: [string, string, string][] = [
      ['/api/projets', "Refonte du système d'information", 'REFONTE-DU-SYSTEME-D'],
      ['/api/projets', 'Été 2027', 'ETE-2027'],
      ['/api/modeles', 'été 2027', 'ETE-2027-2'],
      ['/api/projets', 'ETE 2027', 'ETE-2027-3'],
      ['/api/projets', "REFONTE du système d'informations", 'REFONTE-DU-SYSTEME-2'],
      ['/api/projets', '?!', 'PROJET'],
    ];
    for (const [adresse, nom, code] of cas) {
      expect((await cree(a, adresse, { nom })).code, nom).toBe(code);
    }
    expect((await cree(a, '/api/projets', { nom: 'Été 2027', code: 'mien' })).code).toBe('mien');
    const avant = await empreinte(ctx);
    for (const adresse of ['/api/projets', '/api/modeles']) {
      const r = await appel(ctx, a).post(adresse, { nom: 'X', code: '', date_debut: '2027-01-04' });
      expect(r.statusCode).toBe(400);
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('PCO-2 : copie sans code, sous-projets compris', async () => {
    const a = await admin();
    const p = await creerProjet(ctx, a, { code: 'P', nom: 'Pilote' });
    await creerProjet(ctx, a, { code: 'S', nom: 'Sous', parent_id: p.id });
    await creerProjet(ctx, a, { code: 'PILOTE-S', nom: 'Autre' });
    const copie = await cree(a, `/api/projets/${p.id}/copie`, { nom: 'Pilote' });
    expect(copie.code).toBe('PILOTE-2');
    const { rows } = await ctx.pool.query('SELECT code FROM projet WHERE parent_id = $1', [
      copie.id,
    ]);
    expect(rows).toEqual([{ code: 'PILOTE-2-S' }]);
  });

  it('PCO-3 : cinq créations simultanées de même nom', async () => {
    const a = await admin();
    const lues = await Promise.all(
      Array.from({ length: 5 }, () => cree(a, '/api/projets', { nom: 'Même' })),
    );
    expect(lues.map((x) => x.code).sort()).toEqual([
      'MEME',
      'MEME-2',
      'MEME-3',
      'MEME-4',
      'MEME-5',
    ]);
  });
});
