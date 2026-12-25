// Lot bornes (D-520) : BGFW-1 (docs/tests.md). Les champs « Nom » s'arrêtent à la longueur admise par l'API.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOM_MAX } from '../src/champsActivite.js';

const ECRANS = join(import.meta.dirname, '../src/screens');
/** Fichier → nombre de champs « Nom » d'un projet, d'un modèle, d'un élément, d'un calendrier ou d'un utilisateur. */
const CHAMPS: Record<string, number> = {
  'Calendriers.tsx': 1,
  'Modeles.tsx': 1,
  'Projets.tsx': 1,
  'Utilisateurs.tsx': 2,
  'projet/DialogueCopie.tsx': 1,
  'projet/DialogueModifProjet.tsx': 1,
  'projet/FormulairesEdition.tsx': 2,
  'projet/PlanningProjet.tsx': 1,
};

describe('Longueur des noms (D-520)', () => {
  it('BGFW-1 : chaque champ « Nom » porte la limite de 200 caractères', () => {
    expect(NOM_MAX).toBe(200);
    for (const [fichier, nombre] of Object.entries(CHAMPS)) {
      const source = readFileSync(join(ECRANS, fichier), 'utf8');
      const champs = source.match(/<Field\s+label=\{t\('Nom'\)\}[\s\S]*?\/>/g) ?? [];
      expect(champs, fichier).toHaveLength(nombre);
      for (const c of champs) expect(c, fichier).toContain('maxLength={NOM_MAX}');
    }
  });
});
