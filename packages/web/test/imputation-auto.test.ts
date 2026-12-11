// Lot imputation-auto (D-418) : IAW-1 et IAW-2. Textes recopiés de SPEC §4 « Imputation automatique
// (imputation-auto, D-418) », point 41.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { imputationAutoPermise, texteRefusAssignation } from '../src/chargeTaux';
import { avertissementAvantProjet } from '../src/champsActivite';
import {
  lignesModifiees,
  messageRefusFeuille,
  type LigneFeuille,
} from '../src/imputations/logique';

const ligne = (assignation_id: number, automatique: boolean): LigneFeuille =>
  ({
    assignation_id,
    projet_id: 1,
    projet_code: 'P',
    activite_id: assignation_id,
    activite_nom: 'Pilotage',
    wbs: '1',
    projet_nom: 'Projet',
    parents: [],
    assignee: 0,
    planifie_semaine: 0,
    reel_cumule: 0.3,
    reste: 0,
    modifiable: true,
    automatique,
    imputations: [{ jour: '2027-01-11', charge: 0.3 }],
  }) as LigneFeuille;

describe('imputation automatique, écran (SPEC §4 D-418 point 41)', () => {
  it('IAW-1 : lignesModifiees n’envoie jamais une ligne automatique', () => {
    const saisie = {
      1: { charges: { '2027-01-11': '0,5' } },
      2: { charges: { '2027-01-11': '0,5' } },
    };
    expect(lignesModifiees([ligne(1, true), ligne(2, false)], saisie)).toEqual([
      { assignation_id: 2, imputations: [{ jour: '2027-01-11', charge: 0.5 }] },
    ]);
  });

  it('IAW-2 : textes des refus imputation_auto_impossible et ligne_automatique', () => {
    expect(
      texteRefusAssignation(
        new ApiError(422, 'Imputation automatique impossible', 'imputation_auto_impossible'),
      ),
    ).toBe("L'imputation automatique demande la charge depuis le taux, en mode régulier.");
    expect(messageRefusFeuille(422, 'ligne_automatique')).toBe(
      'Cette ligne est imputée automatiquement.',
    );
  });
});

describe('imputation automatique, case visible en REGUL seulement (SPEC §4 D-419 point 41)', () => {
  it('IAW-3 : imputationAutoPermise : vrai en REGUL seulement', () => {
    expect(imputationAutoPermise('REGUL')).toBe(true);
    for (const mode of ['ETAL', 'ASAP', 'MAN', 'START', '']) {
      expect(imputationAutoPermise(mode), mode).toBe(false);
    }
  });
});

// Lot imputation-auto-3 (D-421) : IAW-4. Texte recopié de SPEC §4 point 41 amendé.
describe('avertissement « activité avant le projet » (IAW-4, D-421)', () => {
  const texte =
    "L'activité commence avant le projet (15/01/2027) : rien n'est planifié ni imputé avant cette date.";
  it('IAW-4 : texte pour REGUL et début validé antérieur au début du projet ; rien sinon', () => {
    expect(avertissementAvantProjet('REGUL', '2027-01-07', '2027-01-15')).toBe(texte);
    expect(avertissementAvantProjet('REGUL', '2027-01-14', '2027-01-15')).toBe(texte);
    expect(avertissementAvantProjet('REGUL', '2027-01-15', '2027-01-15')).toBeNull();
    expect(avertissementAvantProjet('REGUL', '2027-01-20', '2027-01-15')).toBeNull();
    expect(avertissementAvantProjet('REGUL', '', '2027-01-15')).toBeNull();
    expect(avertissementAvantProjet('REGUL', null, '2027-01-15')).toBeNull();
    expect(avertissementAvantProjet('REGUL', '2027-01-07', null)).toBeNull();
    expect(avertissementAvantProjet('ETAL', '2027-01-07', '2027-01-15')).toBeNull();
    expect(avertissementAvantProjet('START', '2027-01-07', '2027-01-15')).toBeNull();
  });
});
