// Lot sur-mesure-3 (D-510) : découpage par jalon et par maturité, écran (SPEC §12.8 point 14), SMW-6.
import { describe, expect, it } from 'vitest';
import { definitionValide } from '../../api/src/charge/sur-mesure';
import {
  adresseSurMesure,
  avecDecoupage,
  avecMaturites,
  DEFINITION_DEFAUT,
  EXEMPLES,
  parametresSurMesure,
} from '../src/plan-de-charge/sur-mesure';

describe('Onglet « Sur mesure », jalons (§12.8 point 14)', () => {
  it('SMW-6 : adresse, changement de découpage, exemples', () => {
    const q =
      'onglet=sur-mesure&lignes=projet&valeur=impute&colonnes=jalon&maturite=Alpha&maturite=R%26D%2C%20lot';
    const lu = parametresSurMesure(new URLSearchParams(q));
    expect(lu).toEqual({
      definition: {
        lignes: ['projet'],
        valeur: 'impute',
        colonnes: 'jalon',
        maturite: ['Alpha', 'R&D, lot'],
      },
      corrige: false,
    });
    expect(adresseSurMesure(lu.definition)).toBe(`/pilotage?${q}`);
    expect(avecDecoupage(lu.definition, 'maturite')).toEqual({
      ...lu.definition,
      colonnes: 'maturite',
    });
    expect(avecDecoupage(lu.definition, 'mois')).toEqual({
      lignes: ['projet'],
      valeur: 'impute',
      colonnes: 'mois',
    });
    // Choix triés : l'ordre des clics ne change pas la vue ; aucun choix : tous les jalons.
    expect(avecMaturites(lu.definition, ['RC', 'alpha', 'Beta']).maturite).toEqual([
      'alpha',
      'Beta',
      'RC',
    ]);
    expect(avecMaturites(lu.definition, [])).toEqual({
      lignes: ['projet'],
      valeur: 'impute',
      colonnes: 'jalon',
    });
    const nouveaux = EXEMPLES.filter((e) => ['jalon', 'maturite'].includes(e.definition.colonnes));
    expect(nouveaux.map((e) => [e.nom, e.definition])).toEqual([
      ['Temps imputé par jalon', { ...DEFINITION_DEFAUT, colonnes: 'jalon' }],
      [
        'Temps imputé par maturité et par projet',
        { lignes: ['projet'], valeur: 'impute', colonnes: 'maturite' },
      ],
    ]);
    for (const e of nouveaux) expect(definitionValide(e.definition), e.nom).toEqual(e.definition);
  });
});
