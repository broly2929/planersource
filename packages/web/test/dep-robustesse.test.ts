import { describe, expect, it } from 'vitest';
import { nomBarreRessource } from '../src/accueil/logique.js';
import { candidatsDependance, type LigneArbo } from '../src/saisieActivites.js';
import { bornesApresParent, candidatsBornes } from '../src/screens/projet/bornes.js';

/*
 * Lot dep-robustesse (D-311), contrat :
 *   screens/projet/bornes.ts :
 *     candidatsBornes(lignes, id, parent?) : en modification (id non null), `parent` = parent choisi dans le dialogue
 *       (undefined : inchangé, ancêtres actuels exclus ; null : racine) ; exclus : l'activité, ses descendants, le
 *       parent choisi et ses ancêtres
 *     bornesApresParent(lignes, parent, apres, avant, id?) : borne devenue interdite vidée, en modification aussi
 *   saisieActivites.ts : candidatsDependance(lignes, id, parent?) : en plus, parent choisi et ses ancêtres exclus
 *   accueil/logique.ts : nomBarreRessource(ligne) avec `activite.bornes`
 * Règles recopiées de SPEC §6 Affichage 17, §6 « Saisie des activités » point 2, §6 « Accueil : planning d'une
 * ressource » point 9 (modifiés par D-311) et de D-209 (7).
 */

//  1 A                 (activité)
//    1.1 B
//      1.1.1 X         (activité modifiée)
//        1.1.1.1 Z     (descendant de X)
//  2 C
//    2.1 D
//  3 J                 (jalon)
const L: LigneArbo[] = [
  { id: 1, type: 'activite', parent_id: null, wbs: '1', nom: 'A' },
  { id: 2, type: 'activite', parent_id: 1, wbs: '1.1', nom: 'B' },
  { id: 3, type: 'activite', parent_id: 2, wbs: '1.1.1', nom: 'X' },
  { id: 7, type: 'activite', parent_id: 3, wbs: '1.1.1.1', nom: 'Z' },
  { id: 4, type: 'activite', parent_id: null, wbs: '2', nom: 'C' },
  { id: 5, type: 'activite', parent_id: 4, wbs: '2.1', nom: 'D' },
  { id: 6, type: 'jalon', parent_id: null, wbs: '3', nom: 'J' },
];
const valeurs = (options: { value: string }[]) => options.map((o) => o.value);

describe('candidats après un changement de parent dans « Modifier l’activité » (D-311)', () => {
  it('DRW-1 : candidatsBornes et bornesApresParent en modification : parent choisi et ses ancêtres exclus, anciens ancêtres proposés, borne interdite vidée', () => {
    expect(valeurs(candidatsBornes(L, 3))).toEqual(['', '4', '5', '6']);
    expect(valeurs(candidatsBornes(L, 3, 5))).toEqual(['', '1', '2', '6']);
    expect(valeurs(candidatsBornes(L, 3, null))).toEqual(['', '1', '2', '4', '5', '6']);
    expect(bornesApresParent(L, 5, '4', '1', 3)).toEqual({ apres: '', avant: '1' });
    expect(bornesApresParent(L, 5, '6', '2', 3)).toEqual({ apres: '6', avant: '2' });
    expect(bornesApresParent(L, 5, '5', '6', 3)).toEqual({ apres: '', avant: '6' });
  });

  it('DRW-2 : candidatsDependance avec un parent choisi : ancêtres actuels, parent choisi et ses ancêtres exclus', () => {
    expect(valeurs(candidatsDependance(L, 3))).toEqual(['4', '5', '6']);
    expect(valeurs(candidatsDependance(L, 3, 5))).toEqual(['6']);
    expect(valeurs(candidatsDependance(L, 3, null))).toEqual(['4', '5', '6']);
    expect(valeurs(candidatsDependance(L, 3, 2))).toEqual(['4', '5', '6']);
  });
});

describe('planning d’une ressource : nom de la barre d’une activité étalée (D-311)', () => {
  it('DRW-4 : « <code> · <wbs> <nom>, du … au …, après <Après>, avant <Avant> », puis les drapeaux ; ligne sans bornes inchangée', () => {
    const etalee = {
      assignation_id: 1,
      projet: { id: 1, code: 'P1', nom: 'Projet un' },
      activite: {
        id: 2,
        nom: 'Accompagnement',
        wbs: '1.2',
        mode: 'ETAL',
        bornes: {
          apres: { id: 7, nom: 'Mise en service' },
          avant: { id: 8, nom: 'Revue finale' },
        },
        parents: [],
      },
      debut_planifie: '2027-01-04',
      fin_planifiee: '2027-01-06',
      charge_assignee: 2,
      charge_reelle: 0,
      reste_a_faire: 2,
      drapeaux: ['retard'],
    };
    expect(nomBarreRessource(etalee)).toBe(
      'P1 · 1.2 Accompagnement, du 04/01/2027 au 06/01/2027, après Mise en service, avant Revue finale, retard',
    );
    const ordinaire = {
      ...etalee,
      activite: { id: 2, nom: 'Analyse', wbs: '1.2', mode: 'ASAP', bornes: null, parents: [] },
    };
    expect(nomBarreRessource(ordinaire)).toBe(
      'P1 · 1.2 Analyse, du 04/01/2027 au 06/01/2027, retard',
    );
  });
});
