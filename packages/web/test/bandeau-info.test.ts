import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rapportContraste } from '@planersource/engine';

/*
 * Lot param-5 (D-393) : lisibilité du bandeau d'information (SPEC §8 « Paramètres (param, D-374) » point 5, marque
 * D-393) : texte `info` sur fond `info-bg` à au moins 4,5:1 en mode clair et en mode sombre, CTR-17. Les valeurs sont
 * lues dans `index.css` (bloc `@theme` pour le clair, bloc `[data-mode='sombre']` pour le sombre).
 */
const css = readFileSync(join(import.meta.dirname, '../src/index.css'), 'utf8');
const debutSombre = css.search(/\[data-mode=['"]sombre['"]\]\s*\{/);
const valeur = (bloc: string, role: string): string => {
  const m = bloc.match(new RegExp(`--color-${role}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  expect(m, `--color-${role}`).not.toBeNull();
  return m![1]!;
};

describe('bandeau d’information, contraste (CTR-17)', () => {
  it('CTR-17 : `info` sur `info-bg` à au moins 4,5:1 en clair et en sombre', () => {
    expect(debutSombre).toBeGreaterThan(0);
    const clair = css.slice(0, debutSombre);
    const sombre = css.slice(debutSombre, css.indexOf('}', debutSombre));
    expect(
      rapportContraste(valeur(clair, 'info'), valeur(clair, 'info-bg')),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      rapportContraste(valeur(sombre, 'info'), valeur(sombre, 'info-bg')),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
