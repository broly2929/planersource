// Lot langue-3 (D-472 ; SPEC §8 « Paramètres (param, D-374) » point 12 e) : LNGW-10 à LNGW-12.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en as serveur } from '../../api/src/langue/en.js';
import { en } from '../src/langue/en';

describe('Textes communs au serveur et à l’écran (SPEC §8 point 12 e)', () => {
  afterEach(() => vi.resetModules());

  it('LNGW-10 : même traduction des deux côtés, valeurs gardées', () => {
    const ecran: Record<string, string> = en;
    const valeurs = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const [cle, texte] of Object.entries(serveur)) {
      if (cle in ecran) expect(ecran[cle], cle).toBe(texte);
      expect(valeurs(texte), cle).toEqual(valeurs(cle));
      expect(texte.trim(), cle).not.toBe('');
      expect(texte, cle).not.toMatch(/[«»]| [:;?!]/);
    }
  });

  it('LNGW-11 : utilisateur supprimé ou inactif', async () => {
    vi.resetModules();
    const langue = await import('../src/langue');
    const { libelleRessource } = await import('../src/plan-de-charge/logique');
    expect(langue.nomUtilisateur('Alice (supprimé)')).toBe('Alice (supprimé)');
    expect(libelleRessource('Alice (supprimé)', false)).toBe('Alice (supprimé)');
    langue.definirLangue('en', en);
    expect(langue.nomUtilisateur('Alice (supprimé)')).toBe('Alice (deleted)');
    expect(langue.nomUtilisateur('Alice')).toBe('Alice');
    expect(libelleRessource('Alice (supprimé)', false)).toBe('Alice (deleted)');
    expect(libelleRessource('Alice', false)).toBe('Alice (inactive)');
  });

  it('LNGW-12 : `main.tsx` n’importe aucun écran avant que la langue soit posée', () => {
    // Un import statique est évalué sans attendre le dictionnaire (serveur de développement, donc démonstration) : les
    // textes gardés dans une constante de module resteraient en français.
    const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
    const statiques = [...source.matchAll(/^import .*?'(.+)';$/gm)].map((m) => m[1]);
    expect(statiques).toEqual(['./index.css', './langue/init']);
    expect(source.indexOf('await preparerLangue()')).toBeGreaterThan(0);
    expect(source.indexOf('await preparerLangue()')).toBeLessThan(source.indexOf('await import('));
  });
});
