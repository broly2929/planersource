import { describe, expect, it } from 'vitest';
import { ecrireReplis, grouperParProjet, lireReplis } from '../src/screens/mesTaches.js';

/*
 * Lot mes-taches (D-314), contrat :
 *   screens/mesTaches.ts :
 *     grouperParProjet(taches) → { code, nom, taches }[] : un groupe par projet (code), dans l'ordre de première
 *       apparition de la liste ; lignes dans l'ordre de la liste (D-314 (c)).
 *     lireReplis(stockage, utilisateurId, codes) → Set<string> : codes des projets repliés, lus sous la clé
 *       `planersource.mes-taches.replis.<id>` ; code absent de `codes` ignoré ; stockage absent, en panne ou
 *       valeur illisible : ensemble vide, aucune erreur (D-314 (d)).
 *     ecrireReplis(stockage, utilisateurId, replis) : écrit la liste des codes repliés sous cette clé ;
 *       stockage absent ou en panne : ignoré.
 */

const tache = (id: number, code: string, nom: string, activite: string) => ({
  assignation_id: id,
  projet: { code, nom },
  activite: { nom: activite, wbs: String(id) },
});

/** Stockage en mémoire (interface `Storage` réduite). */
function memoire(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    contenu: m,
  };
}
const enPanne = {
  getItem: (): string | null => {
    throw new Error('stockage indisponible');
  },
  setItem: (): void => {
    throw new Error('stockage indisponible');
  },
};

describe('Mes tâches groupé par projet (D-314)', () => {
  it('MTW-1 : groupes dans l’ordre de première apparition, lignes dans l’ordre de la liste, nom, code et nombre', () => {
    const liste = [
      tache(1, 'ZZ', 'Zêta projet', 'Z tôt'),
      tache(2, 'AA', 'Alpha projet', 'A milieu'),
      tache(3, 'ZZ', 'Zêta projet', 'Z tard'),
      tache(4, 'MM', 'Mu projet', 'M seul'),
    ];
    const groupes = grouperParProjet(liste);
    expect(groupes.map((g) => [g.code, g.nom, g.taches.length])).toEqual([
      ['ZZ', 'Zêta projet', 2],
      ['AA', 'Alpha projet', 1],
      ['MM', 'Mu projet', 1],
    ]);
    expect(groupes[0]!.taches.map((t) => t.activite.nom)).toEqual(['Z tôt', 'Z tard']);
    expect(groupes[1]!.taches).toEqual([liste[1]]);
    expect(grouperParProjet([])).toEqual([]);
  });

  it('MTW-2 : replis par compte sous `planersource.mes-taches.replis.<id>`, projet absent ignoré, stockage indisponible sans erreur', () => {
    const s = memoire();
    ecrireReplis(s, 7, ['ZZ']);
    expect(s.contenu.get('planersource.mes-taches.replis.7')).toBe('["ZZ"]');
    expect([...lireReplis(s, 7, ['ZZ', 'AA'])]).toEqual(['ZZ']);
    // Autre compte, même navigateur : rien de replié.
    expect([...lireReplis(s, 8, ['ZZ', 'AA'])]).toEqual([]);
    ecrireReplis(s, 8, ['AA']);
    expect([...lireReplis(s, 7, ['ZZ', 'AA'])]).toEqual(['ZZ']);
    expect([...lireReplis(s, 8, ['ZZ', 'AA'])]).toEqual(['AA']);
    // Projet absent de la liste : ignoré.
    expect([
      ...lireReplis(memoire({ 'planersource.mes-taches.replis.7': '["XX","AA"]' }), 7, ['AA']),
    ]).toEqual(['AA']);
    // Stockage absent, en panne, valeur illisible ou d'un autre type : aucun repli, aucune erreur.
    expect([...lireReplis(null, 7, ['ZZ'])]).toEqual([]);
    expect([...lireReplis(enPanne, 7, ['ZZ'])]).toEqual([]);
    expect([
      ...lireReplis(memoire({ 'planersource.mes-taches.replis.7': '{' }), 7, ['ZZ']),
    ]).toEqual([]);
    expect([
      ...lireReplis(memoire({ 'planersource.mes-taches.replis.7': '{"ZZ":1}' }), 7, ['ZZ']),
    ]).toEqual([]);
    expect(() => ecrireReplis(null, 7, ['ZZ'])).not.toThrow();
    expect(() => ecrireReplis(enPanne, 7, ['ZZ'])).not.toThrow();
  });
});
