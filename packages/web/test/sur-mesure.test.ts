// Lot sur-mesure-1 (D-508) : fonctions pures de l'onglet « Sur mesure » de Pilotage (SPEC §12.8 point 10), SMW-1 à SMW-4.
import { describe, expect, it } from 'vitest';
import { definitionValide } from '../../api/src/charge/sur-mesure';
import {
  adresseSurMesure,
  ajouterDimension,
  DEFINITION_DEFAUT,
  deplacerDimension,
  EXEMPLES,
  libellesRepetes,
  memeDefinition,
  parametresSurMesure,
  retirerDimension,
} from '../src/plan-de-charge/sur-mesure';

const lire = (q: string) => parametresSurMesure(new URLSearchParams(q));

describe('Onglet « Sur mesure » (§12.8 point 10)', () => {
  it('SMW-1 : adresse par défaut, gardée ou corrigée', () => {
    const defaut =
      '/pilotage?onglet=sur-mesure&lignes=projet,equipe,activite,sous-activite&valeur=impute&colonnes=aucun';
    expect(DEFINITION_DEFAUT).toEqual({
      lignes: ['projet', 'equipe', 'activite', 'sous-activite'],
      valeur: 'impute',
      colonnes: 'aucun',
    });
    expect(adresseSurMesure(DEFINITION_DEFAUT)).toBe(defaut);
    expect(lire('onglet=sur-mesure')).toEqual({ definition: DEFINITION_DEFAUT, corrige: true });
    expect(lire(defaut.split('?')[1]!)).toEqual({ definition: DEFINITION_DEFAUT, corrige: false });
    const q = 'onglet=sur-mesure&lignes=otp&valeur=restant&colonnes=mois&periode=exercice&projet=4';
    const lu = lire(q);
    expect(lu.corrige).toBe(false);
    expect(adresseSurMesure(lu.definition)).toBe(`/pilotage?${q}`);
    expect(lire(q.replace('otp', 'inconnue'))).toEqual({
      definition: DEFINITION_DEFAUT,
      corrige: true,
    });
  });

  it('SMW-2 : ajouter, retirer, avancer, reculer une dimension', () => {
    expect(ajouterDimension(['projet'], 'otp')).toEqual(['projet', 'otp']);
    expect(ajouterDimension(['projet'], 'projet')).toEqual(['projet']);
    expect(retirerDimension(['projet', 'otp'], 'projet')).toEqual(['otp']);
    expect(retirerDimension(['otp'], 'otp')).toEqual(['otp']);
    expect(deplacerDimension(['projet', 'otp', 'equipe'], 'otp', -1)).toEqual([
      'otp',
      'projet',
      'equipe',
    ]);
    expect(deplacerDimension(['projet', 'otp'], 'otp', 1)).toEqual(['projet', 'otp']);
  });

  it('SMW-3 : libellés non répétés', () => {
    expect(
      libellesRepetes([
        ['P1', 'Dev', '1 A'],
        ['P1', 'Dev', '2 B'],
        ['P1', 'Ops', '2 B'],
        ['P2', 'Ops', null],
        ['P2', 'Ops', null],
      ]),
    ).toEqual([
      [false, false, false],
      [true, true, false],
      [true, false, false],
      [false, false, false],
      [true, true, true],
    ]);
  });

  it('SMW-4-r1 : premiers exemples de la SPEC ; « (modifiée) »', () => {
    expect(EXEMPLES.slice(0, 4).map((e) => [e.nom, e.definition])).toEqual([
      ['Temps imputé par activité', DEFINITION_DEFAUT],
      [
        'Temps imputé par équipe et par projet',
        { lignes: ['equipe'], valeur: 'impute', colonnes: 'projet' },
      ],
      [
        'Reste à faire par exercice',
        {
          lignes: ['projet', 'equipe', 'activite', 'sous-activite'],
          valeur: 'restant',
          colonnes: 'exercice',
        },
      ],
      [
        "Temps imputé par code d'imputation et par mois",
        {
          lignes: ['otp', 'activite'],
          valeur: 'impute',
          colonnes: 'mois',
          periode: 'exercice',
        },
      ],
    ]);
    for (const e of EXEMPLES) expect(definitionValide(e.definition), e.nom).toEqual(e.definition);
    expect(memeDefinition(DEFINITION_DEFAUT, { ...DEFINITION_DEFAUT })).toBe(true);
    expect(memeDefinition(DEFINITION_DEFAUT, { ...DEFINITION_DEFAUT, projet: 1 })).toBe(false);
  });
});
