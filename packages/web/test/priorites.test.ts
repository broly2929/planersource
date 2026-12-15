import { describe, expect, it } from 'vitest';
import {
  lireActiviteCible,
  lienActivite,
  noteTronque,
  phraseDerniereModification,
  texteActivite,
  texteChemin,
  texteRessources,
} from '../src/screens/priorites.js';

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

describe('onglet Priorités : chemin, lien et ressources (priorites-rex, D-426)', () => {
  const chemin = [
    { id: 1, wbs: '2', nom: 'Lot B' },
    { id: 2, wbs: '2.1', nom: 'Recette' },
  ];

  it('PRW-3 : chemin « <WBS> <nom> » séparés par « › » ; sans chemin : l’activité seule', () => {
    expect(texteChemin(chemin)).toBe('2 Lot B › 2.1 Recette');
    expect(texteChemin([])).toBe('');
    expect(texteActivite({ wbs: '2.1.3', nom: 'Tests', chemin })).toBe(
      '2 Lot B › 2.1 Recette › 2.1.3 Tests',
    );
    expect(texteActivite({ wbs: '1', nom: 'Seule', chemin: [] })).toBe('1 Seule');
  });

  it('PRW-4 : lienActivite(7, 42) = /projets/7?onglet=gantt&activite=42', () => {
    expect(lienActivite(7, 42)).toBe('/projets/7?onglet=gantt&activite=42');
  });

  it('PRW-5 : texteRessources : « — » si aucune, noms séparés par « , »', () => {
    expect(texteRessources([])).toBe('—');
    expect(texteRessources(['Alice', 'Bob'])).toBe('Alice, Bob');
  });

  it('PRW-6 : lireActiviteCible : entier positif seulement', () => {
    expect(lireActiviteCible('42')).toBe(42);
    for (const v of [null, '', 'x', '4.2', '-1', '0']) expect(lireActiviteCible(v)).toBeNull();
  });
});
