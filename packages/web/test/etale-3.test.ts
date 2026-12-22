import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { champsDuMode } from '../src/champsActivite.js';
import { chargeDepuisTauxPermise } from '../src/chargeTaux.js';
import { messageRefusSuppression } from '../src/components/Confirmation.js';
import { titreBarre, traitsBornes } from '../src/gantt/bornes.js';
import { nomAccessible } from '../src/gantt/clavier.js';
import {
  CENTRE_BARRE,
  DEMI_JALON,
  HAUTEUR_LIGNE,
  PX_PAR_JOUR,
  largeurBarre,
  positionJour,
} from '../src/gantt/echelle.js';
import { corpsPatchGeste, gestesPermis } from '../src/gantt/gestes.js';
import type { ElementGantt, LigneGantt } from '../src/gantt/GanttSvg.js';
import { libelleMode as libelleModeGantt, nomBarre } from '../src/gantt/libelles.js';
import { pointsLien, type Rect } from '../src/gantt/liens.js';
import { aideMode, libelleMode, MODES_PLANIFICATION } from '../src/modes.js';
import {
  bornesCompletes,
  bornesVisibles,
  candidatsBornes,
  corpsBornes,
  texteBornesRetirees,
  texteRefusBornes,
} from '../src/screens/projet/bornes.js';
import type { LigneArbo } from '../src/saisieActivites.js';

/*
 * Lot etale-3 (D-299), contrat :
 *   modes.ts : ETAL entre REGUL et MAN ; champsActivite.ts : champsDuMode('ETAL') n'affiche rien
 *   screens/projet/bornes.ts :
 *     candidatsBornes(lignes, id | null) → [{ value, label }], option vide en tête
 *     texteBornesRetirees(modeInitial, mode, apresInitial, avantInitial, lignes) → texte | null
 *     bornesVisibles(mode) → booléen ; corpsBornes(mode, apres, avant) → corps ; bornesCompletes(mode, apres, avant)
 *     texteRefusBornes(err, modeEtal) → texte | null
 *   chargeTaux.ts : chargeDepuisTauxPermise(mode) ; components/Confirmation.tsx : messageRefusSuppression(err)
 *   gantt/bornes.ts : traitsBornes(lignes, origine, zoom) → [{ element, cote, points }], titreBarre(element)
 *   gantt/clavier.ts : nomAccessible(ligne, client, lignes) ; gantt/libelles.ts : nomBarre(…, bornes?)
 * Libellé et aide recopiés de SPEC §6 Affichage 17 (D-299).
 */

describe('Table des modes avec ETAL (ETW-1)', () => {
  // révision ETW-1-r1 (D-447, D-271) : EQUIPE ajouté après MAN
  it('ETW-1-r1 : ETAL entre REGUL et MAN, libellé et aide de la SPEC', () => {
    expect(MODES_PLANIFICATION.map((m) => m.code)).toEqual([
      'ASAP',
      'START',
      'STARR',
      'ALAP',
      'FDUR',
      'DDUR',
      'REGUL',
      'ETAL',
      'MAN',
      'EQUIPE',
    ]);
    expect(libelleMode('ETAL')).toBe('Étalé entre deux éléments');
    expect(libelleModeGantt('ETAL')).toBe('Étalé entre deux éléments');
    expect(aideMode('ETAL')).toBe(
      'Charge répartie également sur chaque jour ouvré entre la fin de « Après » et le début de « Avant ».',
    );
    expect(champsDuMode('ETAL')).toEqual({
      debut: false,
      fin: false,
      duree: false,
      aideDuree: false,
    });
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
const NBSP = ' ';

describe('Candidats des listes « Après » et « Avant » (ETW-2)', () => {
  it('ETW-2 : sans l’activité, ses ancêtres ni ses descendants ; ordre WBS ; indentation ; homonymes par le WBS', () => {
    // Activité Dev (12) : exclus Dev, son ancêtre Phase (10), son descendant Code (13).
    expect(candidatsBornes(LIGNES, 12)).toEqual([
      { value: '', label: 'Choisir un élément' },
      { value: '11', label: `${NBSP}${NBSP}Étude` },
      { value: '20', label: 'Livraison' },
      { value: '14', label: 'Phase (3)' },
      { value: '15', label: `${NBSP}${NBSP}Recette` },
    ]);
  });

  it('ETW-2 : création (id null) : tous les éléments ; deux niveaux d’indentation ; « Phase (1) » et « Phase (3) »', () => {
    expect(candidatsBornes(LIGNES, null)).toEqual([
      { value: '', label: 'Choisir un élément' },
      { value: '10', label: 'Phase (1)' },
      { value: '11', label: `${NBSP}${NBSP}Étude` },
      { value: '12', label: `${NBSP}${NBSP}Dev` },
      { value: '13', label: `${NBSP}${NBSP}${NBSP}${NBSP}Code` },
      { value: '20', label: 'Livraison' },
      { value: '14', label: 'Phase (3)' },
      { value: '15', label: `${NBSP}${NBSP}Recette` },
    ]);
  });
});

describe('Texte d’aide en sortie d’ETAL (ETW-3)', () => {
  it('ETW-3 : nomme les deux bornes enregistrées, seulement en quittant ETAL', () => {
    const attendu = "Les bornes (après Étude, avant Livraison) seront retirées à l'enregistrement.";
    expect(texteBornesRetirees('ETAL', 'ASAP', 11, 20, LIGNES)).toBe(attendu);
    expect(texteBornesRetirees('ETAL', 'MAN', 11, 20, LIGNES)).toBe(attendu);
    expect(texteBornesRetirees('ETAL', 'ETAL', 11, 20, LIGNES)).toBeNull();
    expect(texteBornesRetirees('ASAP', 'START', null, null, LIGNES)).toBeNull();
    expect(texteBornesRetirees('ASAP', 'ASAP', 11, 20, LIGNES)).toBeNull();
    expect(texteBornesRetirees('ETAL', 'ASAP', null, null, LIGNES)).toBeNull();
  });
});

describe('Listes visibles et corps envoyé (ETW-4, ETW-5)', () => {
  it('ETW-4 : listes visibles seulement en ETAL ; valeurs de départ rendues au retour', () => {
    expect(bornesVisibles('ETAL')).toBe(true);
    for (const m of ['ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'REGUL', 'MAN']) {
      expect(bornesVisibles(m), m).toBe(false);
    }
    const avant = corpsBornes('ETAL', '11', '20');
    corpsBornes('ASAP', '11', '20');
    expect(corpsBornes('ETAL', '11', '20')).toEqual(avant);
  });

  it('ETW-5 : ETAL envoie les deux bornes en entiers ; hors ETAL aucune clé ; liste vide = incomplet', () => {
    expect(corpsBornes('ETAL', '11', '20')).toEqual({ borne_apres_id: 11, borne_avant_id: 20 });
    for (const m of ['ASAP', 'START', 'REGUL', 'MAN']) {
      expect(corpsBornes(m, '11', '20'), m).toEqual({});
    }
    expect(bornesCompletes('ETAL', '11', '20')).toBe(true);
    expect(bornesCompletes('ETAL', '', '20')).toBe(false);
    expect(bornesCompletes('ETAL', '11', '')).toBe(false);
    expect(bornesCompletes('ASAP', '', '')).toBe(true);
  });
});

describe('Case « Charge depuis le taux » (ETW-6)', () => {
  it('ETW-6 : permise en REGUL et en ETAL seulement', () => {
    expect(chargeDepuisTauxPermise('REGUL')).toBe(true);
    expect(chargeDepuisTauxPermise('ETAL')).toBe(true);
    for (const m of ['ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'MAN']) {
      expect(chargeDepuisTauxPermise(m), m).toBe(false);
    }
  });
});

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

const ORIGINE = '2027-01-04';
const jalon = (id: number, nom: string, date: string): LigneGantt =>
  element({ id, type: 'jalon', nom, type_jalon: 'fixe', date_planifiee: date });
const etale = (champs: Partial<ElementGantt> = {}): LigneGantt =>
  element({
    id: 2,
    type: 'activite',
    nom: 'Accompagnement',
    mode: 'ETAL',
    debut_planifie: '2027-01-11',
    fin_planifiee: '2027-01-21',
    borne_apres_id: 1,
    borne_avant_id: 3,
    ...champs,
  });
const LIGNES_GANTT = (x: LigneGantt = etale()): LigneGantt[] => [
  jalon(1, 'Mise en service', '2027-01-08'),
  x,
  jalon(3, 'Revue finale', '2027-01-22'),
];

describe('Nom accessible de la barre ETAL (ETW-7)', () => {
  it('ETW-7 : « …, après <Après>, avant <Avant> » puis les drapeaux', () => {
    const lignes = LIGNES_GANTT();
    expect(nomAccessible(lignes[1]!, false, lignes)).toBe(
      'Accompagnement, du 2027/01/11 au 2027/01/21, après Mise en service, avant Revue finale',
    );
    const retard = LIGNES_GANTT(etale({ drapeaux: ['retard'] }));
    expect(nomAccessible(retard[1]!, false, retard)).toBe(
      'Accompagnement, du 2027/01/11 au 2027/01/21, après Mise en service, avant Revue finale, retard',
    );
    expect(nomBarre('X', '2027-01-11', '2027-01-21', ['retard'], { apres: 'A', avant: 'B' })).toBe(
      'X, du 2027/01/11 au 2027/01/21, après A, avant B, retard',
    );
  });

  it('ETW-7 : inchangé pour une ETAL close, parente, hors ETAL, ou sans borne affichée', () => {
    for (const champs of [{ close: true }, { est_parent: true }, { mode: 'ASAP' }]) {
      const lignes = LIGNES_GANTT(etale(champs));
      expect(nomAccessible(lignes[1]!, false, lignes), JSON.stringify(champs)).toBe(
        'Accompagnement, du 2027/01/11 au 2027/01/21',
      );
    }
    const seule = [etale()];
    expect(nomAccessible(seule[0]!, false, seule)).toBe(
      'Accompagnement, du 2027/01/11 au 2027/01/21',
    );
    expect(nomAccessible(seule[0]!)).toBe('Accompagnement, du 2027/01/11 au 2027/01/21');
  });
});

const rectJalon = (date: string, i: number): Rect => ({
  x: positionJour(ORIGINE, date, 'jour') + PX_PAR_JOUR.jour / 2 - DEMI_JALON,
  largeur: 2 * DEMI_JALON,
  y: i * HAUTEUR_LIGNE + CENTRE_BARRE,
});
const rectBarre = (debut: string, fin: string, i: number): Rect => ({
  x: positionJour(ORIGINE, debut, 'jour'),
  largeur: largeurBarre(debut, fin, 'jour'),
  y: i * HAUTEUR_LIGNE + CENTRE_BARRE,
});

describe('Traits des bornes (ETW-8)', () => {
  it('ETW-8-r1 (axe des barres à CENTRE_BARRE, D-306) : deux traits FD sans flèche, « Après » de la borne à la barre, « Avant » de la barre à la borne', () => {
    const barre = rectBarre('2027-01-11', '2027-01-21', 1);
    expect(traitsBornes(LIGNES_GANTT(), ORIGINE, 'jour')).toEqual([
      {
        element: 2,
        cote: 'apres',
        points: pointsLien('FD', rectJalon('2027-01-08', 0), barre),
      },
      {
        element: 2,
        cote: 'avant',
        points: pointsLien('FD', barre, rectJalon('2027-01-22', 2)),
      },
    ]);
  });

  it('ETW-8 : un trait seul si une borne n’est pas affichée ou n’a pas de date', () => {
    const sansAvant = LIGNES_GANTT().slice(0, 2);
    expect(traitsBornes(sansAvant, ORIGINE, 'jour').map((t) => t.cote)).toEqual(['apres']);
    const nonDate = LIGNES_GANTT();
    nonDate[0] = element({ id: 1, type: 'jalon', nom: 'Mise en service', type_jalon: 'flottant' });
    expect(traitsBornes(nonDate, ORIGINE, 'jour').map((t) => t.cote)).toEqual(['avant']);
  });

  it('ETW-8 : aucun trait pour une ETAL close, parente, sans date, hors ETAL ou sans borne', () => {
    for (const champs of [
      { close: true },
      { est_parent: true },
      { debut_planifie: null, fin_planifiee: null },
      { mode: 'REGUL' },
      { borne_apres_id: null, borne_avant_id: null },
    ] as Partial<ElementGantt>[]) {
      expect(
        traitsBornes(LIGNES_GANTT(etale(champs)), ORIGINE, 'jour'),
        JSON.stringify(champs),
      ).toEqual([]);
    }
  });
});

describe('Barre ETAL : aucun geste, infobulle (ETW-9)', () => {
  it('ETW-9 : aucun geste permis, aucun PATCH', () => {
    const e = {
      type: 'activite' as const,
      mode: 'ETAL',
      debut_planifie: '2027-01-11',
      fin_planifiee: '2027-01-21',
      debut_valide: null,
      fin_valide: null,
    };
    for (const zoom of ['jour', 'semaine'] as const) {
      expect(gestesPermis(e, true, zoom)).toEqual({ corps: false, gauche: false, droite: false });
    }
    const calendrier = { jours_travailles: [1, 2, 3, 4, 5], feries: [] };
    for (const geste of ['corps', 'gauche', 'droite'] as const) {
      expect(corpsPatchGeste(e, geste, 3, calendrier), geste).toBeNull();
    }
  });

  it('ETW-9 : infobulle « Dates fixées par les bornes » pour une ETAL ouverte feuille seulement', () => {
    const el = (champs: Partial<ElementGantt>) =>
      (etale(champs) as { element: ElementGantt }).element;
    expect(titreBarre(el({}))).toBe('Dates fixées par les bornes');
    expect(titreBarre(el({ close: true }))).toBeUndefined();
    expect(titreBarre(el({ est_parent: true }))).toBeUndefined();
    expect(titreBarre(el({ mode: 'ASAP' }))).toBeUndefined();
  });
});

describe('Refus affichés dans le dialogue d’activité (ETW-10)', () => {
  it('ETW-10 : codes de bornes → message de l’API ; cycle → message de l’API en mode ETAL', () => {
    for (const [code, erreur] of [
      ['bornes_requises', 'Bornes requises'],
      ['mode_incompatible', 'Mode incompatible'],
      ['borne_invalide', 'Borne invalide'],
    ] as const) {
      expect(texteRefusBornes(new ApiError(422, erreur, code), true), code).toBe(erreur);
      expect(texteRefusBornes(new ApiError(422, erreur, code), false), code).toBe(erreur);
    }
    const cycle = new ApiError(422, 'Règle de planning non respectée');
    expect(texteRefusBornes(cycle, true)).toBe('Règle de planning non respectée');
    expect(texteRefusBornes(cycle, false)).toBeNull();
    expect(texteRefusBornes(new ApiError(422, 'Autre', 'dates_incoherentes'), true)).toBeNull();
    expect(texteRefusBornes(new ApiError(400, 'Données invalides'), true)).toBeNull();
    expect(texteRefusBornes(new Error('x'), true)).toBeNull();
  });
});

describe('Refus de suppression d’une borne (ETW-11)', () => {
  it('ETW-11 : `borne_etalee` → message de l’API ; les autres textes sont inchangés', () => {
    const nom = 'Borne de l’activité étalée « Accompagnement »';
    expect(messageRefusSuppression(new ApiError(422, nom, 'borne_etalee'))).toBe(nom);
    expect(messageRefusSuppression(new ApiError(422, 'Règle', 'autre'))).toBe(
      'Suppression refusée : elle enfreint une règle du planning.',
    );
    expect(messageRefusSuppression(new ApiError(422))).toBe(
      'Suppression refusée : elle enfreint une règle du planning.',
    );
    expect(messageRefusSuppression(new ApiError(409))).toBe(
      'Suppression refusée : cet élément est encore utilisé.',
    );
    expect(messageRefusSuppression(new ApiError(403))).toBe(
      'Vous n’avez pas le droit d’effectuer cette suppression.',
    );
    expect(messageRefusSuppression(new ApiError(404))).toBe('Cet élément n’existe plus.');
    expect(messageRefusSuppression(new Error('x'))).toBe(
      'Suppression impossible pour le moment. Réessayez.',
    );
  });
});
