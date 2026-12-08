// Voie rapide D-405 : commandes d'une vue choisie, boutons à icône seule (SPEC §12.7 point 23), ICV-1 et ICV-2.
// Contrat : `screens/pilotage/BarreVues.tsx` exporte `CommandesVue({ nom, occupe, onRenommer, onMettreAJour,
// onSupprimer })` : trois boutons à icône, nom accessible et `title` « Renommer la vue <nom> », « Mettre à jour la vue
// <nom> », « Supprimer la vue <nom> », aucun texte visible. Pas d'environnement DOM : rendu serveur.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CommandesVue } from '../src/screens/pilotage/BarreVues.js';

const rendre = (occupe = false) =>
  renderToStaticMarkup(
    createElement(CommandesVue, {
      nom: 'Vue 930',
      occupe,
      onRenommer: () => undefined,
      onMettreAJour: () => undefined,
      onSupprimer: () => undefined,
    }),
  );
const boutons = (html: string) =>
  [...html.matchAll(/<button\b[^>]*>.*?<\/button>/gs)].map((m) => m[0]);
const texteVisible = (b: string) =>
  b
    .replace(/<svg\b.*?<\/svg>/gs, '')
    .replace(/<[^>]+>/g, '')
    .trim();

const NOMS = [
  'Renommer la vue Vue 930',
  'Mettre à jour la vue Vue 930',
  'Supprimer la vue Vue 930',
];

describe('Commandes d’une vue choisie (D-405)', () => {
  it('ICV-1 : trois boutons sans texte visible, nom accessible et infobulle inchangés, icônes masquées', () => {
    const b = boutons(rendre());
    expect(b).toHaveLength(3);
    b.forEach((html, i) => {
      expect(texteVisible(html)).toBe('');
      expect(html).toContain(`aria-label="${NOMS[i]}"`);
      expect(html).toContain(`title="${NOMS[i]}"`);
      expect(html).toContain('aria-hidden="true"');
    });
  });

  it('ICV-2 : cible d’au moins 24 px, « Mettre à jour » désactivée si occupé', () => {
    const b = boutons(rendre(true));
    for (const html of b) expect(html).toMatch(/\bsize-8\b/);
    expect(b[0]).not.toContain('disabled=""');
    expect(b[1]).toContain('disabled=""');
    expect(b[2]).not.toContain('disabled=""');
    expect(boutons(rendre(false))[1]).not.toContain('disabled=""');
  });
});
