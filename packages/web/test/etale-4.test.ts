import { describe, expect, it } from 'vitest';
import { nomsBornes, traitsBornes } from '../src/gantt/bornes.js';
import { nomAccessible } from '../src/gantt/clavier.js';
import type { ElementGantt, LigneGantt } from '../src/gantt/GanttSvg.js';
import {
  bornesApresParent,
  bornesCompletes,
  candidatsBornes,
} from '../src/screens/projet/bornes.js';
import type { LigneArbo } from '../src/saisieActivites.js';

/*
 * Lot etale-4 (D-301), contrat :
 *   gantt/clavier.ts : nomAccessible(ligne, client, lignes, noms?) ; gantt/bornes.ts : nomsBornes(ligne, lignes, noms?)
 *     noms : Map id → nom des éléments du projet (données du projet, non les lignes affichées)
 *   screens/projet/bornes.ts :
 *     candidatsBornes(lignes, id | null, parent | null) : à la création, parent choisi et ses ancêtres exclus
 *     bornesApresParent(lignes, parent | null, apres, avant) → { apres, avant } : borne devenue interdite vidée
 * Règles recopiées de SPEC §6 Affichage 7, 12 et 17 (modifiés par D-301).
 */

const element = (
  champs: Partial<ElementGantt> & Pick<ElementGantt, 'id' | 'type'>,
): LigneGantt => ({
  genre: 'element',
  element: {
    parent_id: null,
    rang: 0,
    wbs: String(champs.id),
    nom: `Élément ${champs.id}`,
    drapeaux: [],
    ...champs,
  },
});

const etale = element({
  id: 2,
  type: 'activite',
  nom: 'Accompagnement',
  mode: 'ETAL',
  debut_planifie: '2027-01-11',
  fin_planifiee: '2027-01-21',
  borne_apres_id: 1,
  borne_avant_id: 3,
});
const avant = element({
  id: 3,
  type: 'jalon',
  nom: 'Revue finale',
  type_jalon: 'fixe',
  date_planifiee: '2027-01-22',
});
// Données du projet : les trois éléments ; lignes affichées : la borne « Après » (1) n'y est pas.
const NOMS = new Map<number, string>([
  [1, 'Mise en service'],
  [2, 'Accompagnement'],
  [3, 'Revue finale'],
]);
const AFFICHEES: LigneGantt[] = [etale, avant];

describe('Nom accessible complet, borne non affichée (ETW-12)', () => {
  it('ETW-12 : noms lus dans les données du projet, même si « Après » n’est pas dans les lignes affichées', () => {
    expect(nomAccessible(etale, false, AFFICHEES, NOMS)).toBe(
      'Accompagnement, du 11/01/2027 au 21/01/2027, après Mise en service, avant Revue finale',
    );
    expect(nomsBornes(etale, AFFICHEES, NOMS)).toEqual({
      apres: 'Mise en service',
      avant: 'Revue finale',
    });
    // Ligne seule : aucune borne affichée, noms toujours donnés par les données.
    expect(nomAccessible(etale, false, [etale], NOMS)).toBe(
      'Accompagnement, du 11/01/2027 au 21/01/2027, après Mise en service, avant Revue finale',
    );
  });

  it('ETW-12 : seuls les traits gardent la règle « deux extrémités affichées »', () => {
    const traits = traitsBornes(AFFICHEES, '2027-01-04', 'jour');
    expect(traits.map((t) => t.cote)).toEqual(['avant']);
  });

  it('ETW-12 : sans bornes seulement si un nom est inconnu des données', () => {
    const incomplet = new Map(NOMS);
    incomplet.delete(1);
    expect(nomAccessible(etale, false, AFFICHEES, incomplet)).toBe(
      'Accompagnement, du 11/01/2027 au 21/01/2027',
    );
  });
});

const arbo = (
  id: number,
  wbs: string,
  nom: string,
  parent_id: number | null = null,
  type: 'activite' | 'jalon' = 'activite',
): LigneArbo => ({ id, type, parent_id, wbs, nom });

// 1 Phase (10) ; 1.1 Étude (11) ; 1.2 Dev (12) ; 1.2.1 Code (13) ; 2 Livraison (jalon 20) ;
// 3 Phase (14, homonyme de 1) ; 3.1 Recette (15)
const LIGNES: LigneArbo[] = [
  arbo(10, '1', 'Phase'),
  arbo(11, '1.1', 'Étude', 10),
  arbo(12, '1.2', 'Dev', 10),
  arbo(13, '1.2.1', 'Code', 12),
  arbo(20, '2', 'Livraison', null, 'jalon'),
  arbo(14, '3', 'Phase'),
  arbo(15, '3.1', 'Recette', 14),
];
const NBSP = '\u00a0';
const valeurs = (parent: number | null) =>
  candidatsBornes(LIGNES, null, parent).map((o) => o.value);

describe('Candidats à la création selon le parent choisi (ETW-13)', () => {
  it('ETW-13 : parent Dev (12) : Dev et son ancêtre Phase (10) exclus ; Code (13), frère de la future activité, gardé', () => {
    expect(candidatsBornes(LIGNES, null, 12)).toEqual([
      { value: '', label: 'Choisir un élément' },
      { value: '11', label: `${NBSP}${NBSP}Étude` },
      { value: '13', label: `${NBSP}${NBSP}${NBSP}${NBSP}Code` },
      { value: '20', label: 'Livraison' },
      { value: '14', label: 'Phase (3)' },
      { value: '15', label: `${NBSP}${NBSP}Recette` },
    ]);
  });

  it('ETW-13 : parent Code (13) : Code, Dev et Phase (1) exclus ; parent Recette (15) : Recette et Phase (3) exclus', () => {
    expect(valeurs(13)).toEqual(['', '11', '20', '14', '15']);
    expect(valeurs(15)).toEqual(['', '10', '11', '12', '13', '20']);
  });

  it('ETW-13 : sans parent : tous les éléments', () => {
    expect(valeurs(null)).toEqual(['', '10', '11', '12', '13', '20', '14', '15']);
  });
});

describe('Borne vidée quand le parent change (ETW-14)', () => {
  it('ETW-14 : la borne devenue interdite est vidée, l’autre est gardée ; saisie incomplète', () => {
    const r = bornesApresParent(LIGNES, 12, '10', '20');
    expect(r).toEqual({ apres: '', avant: '20' });
    expect(bornesCompletes('ETAL', r.apres, r.avant)).toBe(false);
    expect(bornesApresParent(LIGNES, 15, '11', '14')).toEqual({ apres: '11', avant: '' });
    expect(bornesApresParent(LIGNES, 13, '12', '10')).toEqual({ apres: '', avant: '' });
  });

  it('ETW-14 : bornes permises ou vides : inchangées', () => {
    expect(bornesApresParent(LIGNES, 12, '11', '20')).toEqual({ apres: '11', avant: '20' });
    expect(bornesApresParent(LIGNES, null, '10', '12')).toEqual({ apres: '10', avant: '12' });
    expect(bornesApresParent(LIGNES, 12, '', '')).toEqual({ apres: '', avant: '' });
  });
});
