// Lot charge-equipe-3 (D-447) : écrans du mode « Charge d'équipe ». CEW-1 à CEW-4, EFW-1, EFW-2.
// Valeurs recopiées de SPEC §5.6 « EQUIPE, écrans (charge-equipe-3, D-447) », points 1 à 4.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { aideDureeDuMode, champsDuMode } from '../src/champsActivite';
import {
  CHARGE_COMMUNE_INVALIDE,
  analyserChargeCommune,
  corpsChargeCommune,
} from '../src/chargeEquipe';
import { analyserEfficacite, texteRefusEfficacite } from '../src/efficacites';
import { MODES_PLANIFICATION, aideMode, libelleMode } from '../src/modes';
import { MOTIF_RESTE_EQUIPE, motifResteCalcule } from '../src/resteActivite';

describe('Mode « Charge d’équipe » (D-447, points 1 à 3)', () => {
  it('CEW-1-r1 : option « Charge d’équipe », en dernier, avec son aide', () => {
    expect(MODES_PLANIFICATION.at(-1)?.code).toBe('EQUIPE');
    expect(libelleMode('EQUIPE')).toBe("Charge d'équipe");
    expect(aideMode('EQUIPE')).toBe(
      'Charge commune réalisée en parallèle par les ressources assignées, selon leur taux et leur montée en compétence.',
    );
  });

  it('CEW-2 : début, fin et durée affichés ; aide de la durée « seulement sans ressource assignée »', () => {
    expect(champsDuMode('EQUIPE')).toEqual({
      debut: true,
      fin: true,
      duree: true,
      aideDuree: true,
    });
    expect(aideDureeDuMode('EQUIPE')).toBe(
      'Effet sur le planning : seulement sans ressource assignée (longueur de la barre, jours ouvrés).',
    );
  });

  it('CEW-3 : charge commune : analyse du champ et corps envoyé', () => {
    expect(analyserChargeCommune('')).toEqual({ ok: true, valeur: null });
    expect(analyserChargeCommune(' 6 ')).toEqual({ ok: true, valeur: 6 });
    expect(analyserChargeCommune('7,5')).toEqual({ ok: true, valeur: 7.5 });
    expect(analyserChargeCommune('0')).toEqual({ ok: true, valeur: 0 });
    expect(analyserChargeCommune('999999.99')).toEqual({ ok: true, valeur: 999999.99 });
    for (const t of ['-1', '1000000', '1,234', 'abc']) {
      expect(analyserChargeCommune(t), t).toEqual({ ok: false });
    }
    expect(CHARGE_COMMUNE_INVALIDE).toBe('Charge commune invalide.');
    // création : envoyée en EQUIPE seulement
    expect(corpsChargeCommune('EQUIPE', '6', undefined)).toEqual({ charge_commune: 6 });
    expect(corpsChargeCommune('EQUIPE', '', undefined)).toEqual({ charge_commune: null });
    expect(corpsChargeCommune('ASAP', '6', undefined)).toEqual({});
    // modification : envoyée si elle a changé
    expect(corpsChargeCommune('EQUIPE', '6', 6)).toEqual({});
    expect(corpsChargeCommune('EQUIPE', '7,5', 6)).toEqual({ charge_commune: 7.5 });
    expect(corpsChargeCommune('EQUIPE', '', 6)).toEqual({ charge_commune: null });
    expect(corpsChargeCommune('EQUIPE', '', null)).toEqual({});
    expect(corpsChargeCommune('REGUL', '7', 6)).toEqual({});
  });

  it('CEW-4 : assignations d’une activité « Charge d’équipe » : motif du reste calculé', () => {
    expect(MOTIF_RESTE_EQUIPE).toBe(
      'Charge et reste calculés depuis la charge commune à chaque calcul.',
    );
    expect(motifResteCalcule('EQUIPE', false)).toBe(MOTIF_RESTE_EQUIPE);
  });
});

describe('Efficacité d’une ressource (D-447, point 4)', () => {
  it('EFW-1 : valeur de 0,01 à 10, deux décimales au plus', () => {
    expect(analyserEfficacite('0,8')).toBe(0.8);
    expect(analyserEfficacite('10')).toBe(10);
    expect(analyserEfficacite('0.01')).toBe(0.01);
    for (const t of ['0', '10,01', '1,234', 'abc', '']) {
      expect(analyserEfficacite(t), t).toBeNull();
    }
  });

  it('EFW-2-r1 : textes des refus', () => {
    expect(
      texteRefusEfficacite(
        new ApiError(
          409,
          "Période d'efficacité qui chevauche une autre",
          'efficacite_chevauchement',
        ),
      ),
    ).toBe('Cette période chevauche une autre montée en compétence.');
    expect(texteRefusEfficacite(new ApiError(422, 'La date de fin précède la date de début'))).toBe(
      'La date de fin précède la date de début.',
    );
    expect(texteRefusEfficacite(new ApiError(400, 'Données invalides'))).toBe(
      'Données invalides : vérifiez les champs.',
    );
    expect(texteRefusEfficacite(new ApiError(404, 'Efficacité introuvable'))).toBe(
      "Cette montée en compétence n'existe plus.",
    );
    expect(texteRefusEfficacite(new Error('x'))).toBe(
      'Opération impossible pour le moment. Réessayez.',
    );
  });
});
