// Lot sur-mesure-2 (D-509), révisé par sur-mesure-5 (D-512) : dimensions tirées de la situation (SPEC §12.8 point 13), SMW-5.
import { describe, expect, it } from 'vitest';
import { definitionValide, DIMENSIONS } from '../../api/src/charge/sur-mesure';
import { EXEMPLES, parametresSurMesure } from '../src/plan-de-charge/sur-mesure';

describe('Onglet « Sur mesure », situation des personnes (§12.8 point 13)', () => {
  it('SMW-5-r1 : dimensions, exemples et adresse, sans réserve de rôle', () => {
    expect(DIMENSIONS).toEqual([
      ...['projet', 'projet-1', 'projet-2', 'equipe', 'activite', 'sous-activite', 'otp'],
      ...['statut', 'poste', 'site'],
    ]);
    expect(EXEMPLES.map((e) => [e.nom, e.definition]).slice(4, 6)).toEqual([
      [
        'Temps imputé par équipe, interne ou externe, et par projet',
        { lignes: ['equipe', 'statut'], valeur: 'impute', colonnes: 'projet' },
      ],
      [
        "Reste à faire par site d'origine et par mois",
        { lignes: ['site', 'otp', 'activite'], valeur: 'restant', colonnes: 'mois' },
      ],
    ]);
    for (const e of EXEMPLES) {
      expect(definitionValide(e.definition), e.nom).toEqual(e.definition);
    }
    const q = 'onglet=sur-mesure&lignes=equipe,statut&valeur=impute&colonnes=projet';
    expect(parametresSurMesure(new URLSearchParams(q))).toEqual({
      definition: { lignes: ['equipe', 'statut'], valeur: 'impute', colonnes: 'projet' },
      corrige: false,
    });
  });
});
