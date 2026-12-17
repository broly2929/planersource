import { describe, expect, it } from 'vitest';
import { adresseAutreProjet, entreesSelecteur } from '../src/projets/selecteur.js';

/*
 * Lot selecteur-projet (D-437) : SPJW-1, SPJW-2 (docs/tests.md). Règle recopiée de SPEC §3 « Fiche d'un projet :
 * changer de projet (selecteur-projet, D-437) », points 2 et 3. P (SPA, racine), P1 (SPB, sous-projet de P),
 * Q (SPC, racine, rang après P).
 */
const projet = (id: number, code: string, parent: number | null, rang: number) => ({
  id,
  code,
  nom: `Projet ${code}`,
  parent_id: parent,
  rang,
  peut_ecrire: true,
  est_modele: false,
});

describe('SPJW-1 : entrées du menu du titre', () => {
  it('ordre de l’arborescence, profondeurs, libellés, projet ouvert coché', () => {
    const p = projet(10, 'SPA', null, 1);
    const p1 = projet(11, 'SPB', 10, 1);
    const q = projet(12, 'SPC', null, 2);
    const entrees = entreesSelecteur([q, p1, p], 10);
    expect(entrees.map((e) => e.id)).toEqual([10, 11, 12]);
    expect(entrees.map((e) => e.profondeur)).toEqual([0, 1, 0]);
    expect(entrees.map((e) => e.libelle)).toEqual([
      'SPA — Projet SPA',
      'SPB — Projet SPB',
      'SPC — Projet SPC',
    ]);
    expect(entrees.map((e) => e.coche)).toEqual([true, false, false]);
  });
});

describe('SPJW-2 : adresse du projet choisi', () => {
  it('onglet conservé, autres paramètres abandonnés', () => {
    expect(adresseAutreProjet(12, new URLSearchParams('?onglet=affectations&activite=3'))).toBe(
      '/projets/12?onglet=affectations',
    );
    expect(adresseAutreProjet(12, new URLSearchParams(''))).toBe('/projets/12');
    expect(adresseAutreProjet(12, new URLSearchParams('?activite=3'))).toBe('/projets/12');
  });
});
