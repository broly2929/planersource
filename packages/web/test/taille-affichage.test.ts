import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as echelle from '../src/gantt/echelle.js';

/*
 * D-306 : valeurs du porteur (texte 11, 12, 16 px ; ligne 26 px ; barre 13 px) et géométrie de docs/ui.md,
 * « Taille d'affichage (D-306) ». Valeurs recopiées, jamais lues sur le code.
 */
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const jeton = (nom: string) => new RegExp(`${nom}:\\s*([^;]+);`).exec(css)?.[1]?.trim();

describe('Taille d’affichage (D-306)', () => {
  it('TAF-1 : constantes de géométrie du Gantt', () => {
    const e = echelle as unknown as Record<string, number>;
    expect(e.HAUTEUR_LIGNE).toBe(26);
    expect(e.HAUTEUR_BARRE).toBe(13);
    expect(e.DECALAGE_BARRE).toBe(6);
    expect(e.CENTRE_BARRE).toBe(12.5);
    expect(e.HAUTEUR_BARRE_FINE).toBe(5);
    expect(e.DEMI_JALON).toBe(6);
  });

  it('TAF-2 : jetons de texte et d’espacement d’index.css', () => {
    expect(jeton('--text-petit')).toBe('0.6875rem');
    expect(jeton('--text-petit--line-height')).toBe('1rem');
    expect(jeton('--text-normal')).toBe('0.75rem');
    expect(jeton('--text-normal--line-height')).toBe('1rem');
    expect(jeton('--text-titre')).toBe('1rem');
    expect(jeton('--text-titre--line-height')).toBe('1.5rem');
    expect(jeton('--spacing-ligne-gantt')).toBe('26px');
    expect(jeton('--spacing-entete-gantt')).toBe('calc(var(--spacing-ligne-gantt) * 2)');
  });

  it('TAF-3 : taille et pas des repères entre projets', () => {
    const e = echelle as unknown as Record<string, number>;
    expect(e.TAILLE_REPERE).toBe(6);
    expect(e.PAS_REPERE).toBe(12);
  });
});
