import { describe, expect, it } from 'vitest';
import { noteTronque, phraseDerniereModification } from '../src/screens/priorites.js';

/*
 * Lot priorites (D-313), contrat :
 *   screens/priorites.ts : phraseDerniereModification(d) → string
 *     `d` : { quand (horodatage ISO), auteur, ancienne, nouvelle } ou null (ligne de GET /api/priorites).
 * Règle : SPEC « Onglet Priorités » point 5 : « <date> par <auteur> : <ancienne> → <nouvelle> » ;
 * « — » si null. <date> : JJ/MM/AAAA, jour local du navigateur.
 */

describe('onglet Priorités : texte de la dernière modification (D-313)', () => {
  it('PRW-1 : « <date> par <auteur> : <ancienne> → <nouvelle> » ; « — » si null', () => {
    expect(
      phraseDerniereModification({
        quand: '2026-11-30T12:00:00.000Z',
        auteur: 'Anne Admin',
        ancienne: 600,
        nouvelle: 700,
      }),
    ).toBe('30/11/2026 par Anne Admin : 600 → 700');
    expect(phraseDerniereModification(null)).toBe('—');
  });
});

describe('onglet Priorités : plafond de la liste (rapidite-1, D-412 (3))', () => {
  it('PRW-2 : note « Affichage limité aux 1 000 premières activités sur <total>. » si `tronque`, null sinon', () => {
    expect(noteTronque({ tronque: { total: 1001, affichees: 1000 } })).toBe(
      'Affichage limité aux 1 000 premières activités sur 1 001.',
    );
    expect(noteTronque({})).toBeNull();
  });
});
