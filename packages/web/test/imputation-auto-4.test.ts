// Lot imputation-auto-4 (D-423) : TRW-1 à TRW-3. Textes recopiés de SPEC §4 « Imputation automatique au temps restant
// (imputation-auto-4, D-423) », point 52.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import {
  AIDE_CHARGE_RESTE,
  AIDE_TAUX_FIXE,
  AIDE_TEMPS_RESTANT,
  caseChargeTauxVisible,
  choisirModeAuto,
  corpsAutoCreation,
  corpsAutoModification,
  GROUPE_MODE_AUTO,
  RADIO_TAUX_FIXE,
  RADIO_TEMPS_RESTANT,
  texteRefusAssignation,
  type EtatAuto,
} from '../src/chargeTaux';
import { titreAutomatique } from '../src/imputations/logique';
import { MOTIF_RESTE_TEMPS_RESTANT } from '../src/resteActivite';

const depart: EtatAuto = { depuisTaux: true, auto: true, mode: 'taux' };

describe('temps restant, dialogue d’assignation (SPEC §4 D-423 point 52)', () => {
  it('TRW-1 : radios, aides, « Temps restant » décoche et masque la charge depuis le taux ; corps envoyés', () => {
    expect([RADIO_TAUX_FIXE, AIDE_TAUX_FIXE]).toEqual([
      'Taux fixe',
      'Taux × capacité chaque jour.',
    ]);
    expect([RADIO_TEMPS_RESTANT, AIDE_TEMPS_RESTANT]).toEqual([
      'Temps restant',
      'Capacité du jour moins ce qui est saisi ailleurs, absences déduites.',
    ]);
    const reste = choisirModeAuto(depart, 'reste');
    expect(reste).toEqual({ depuisTaux: false, auto: true, mode: 'reste' });
    expect(caseChargeTauxVisible(reste)).toBe(false);
    const taux = choisirModeAuto(reste, 'taux');
    expect(taux).toEqual({ depuisTaux: true, auto: true, mode: 'taux' });
    expect(caseChargeTauxVisible(taux)).toBe(true);
    // case décochée : la charge depuis le taux reste visible, quel que soit le dernier mode
    expect(caseChargeTauxVisible({ depuisTaux: false, auto: false, mode: 'reste' })).toBe(true);
    // TRW-1-r1 (D-424) : la case n'est plus désactivée sans charge depuis le taux (avant : `caseAutoActive` faux)
    // création : envoyé si la case est cochée
    expect(corpsAutoCreation(reste)).toEqual({
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
    expect(corpsAutoCreation(taux)).toEqual({
      imputation_auto: true,
      imputation_auto_mode: 'taux',
    });
    expect(corpsAutoCreation({ depuisTaux: true, auto: false, mode: 'taux' })).toEqual({});
    // modification : envoyé s'il a changé
    expect(corpsAutoModification(depart, reste)).toEqual({ imputation_auto_mode: 'reste' });
    expect(corpsAutoModification(reste, reste)).toEqual({});
    expect(corpsAutoModification(reste, { ...reste, auto: false })).toEqual({
      imputation_auto: false,
    });
    expect(corpsAutoModification({ depuisTaux: false, auto: false, mode: 'taux' }, reste)).toEqual({
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
  });

  it('TRW-2 : texte du refus temps_restant_unique', () => {
    expect(
      texteRefusAssignation(
        new ApiError(422, 'Temps restant déjà utilisé', 'temps_restant_unique'),
      ),
    ).toBe('Cette ressource a déjà une activité au temps restant.');
  });

  it('TRW-3 : title des cases d’une ligne automatique selon le mode', () => {
    expect(titreAutomatique('reste')).toBe('Imputation automatique (temps restant)');
    expect(titreAutomatique('taux')).toBe('Imputation automatique');
    expect(titreAutomatique(undefined)).toBe('Imputation automatique');
  });

  // TRW-4 : textes ajoutés en phase verte (D-423 point 52), écrits avant leur test
  it('TRW-4 : légende, aide de la charge et motif du reste au temps restant', () => {
    expect(GROUPE_MODE_AUTO).toBe('Mode d’imputation automatique');
    expect(AIDE_CHARGE_RESTE).toBe(
      'Recalculée à chaque calcul : capacité laissée libre, plafonnée par le taux.',
    );
    expect(MOTIF_RESTE_TEMPS_RESTANT).toBe('Reste calculé à chaque calcul : temps restant.');
  });
});
