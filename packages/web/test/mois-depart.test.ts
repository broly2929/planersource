// Voie rapide D-405 : saisie du « Mois de départ » du Pilotage (SPEC §12.7 points 32 à 34), MDS-1 à MDS-3.
// Sous Firefox, `type="month"` est un champ de texte : chaque frappe envoie une valeur incomplète. Contrat :
// `plan-de-charge/periode.ts` exporte `saisirMois(valeur)` → { brouillon, appliquer } : `appliquer` est le mois complet
// valide (AAAA-MM entre 2000-01 et 2099-12) à appliquer, sinon null ; `brouillon` est la valeur à garder dans la case
// tant qu'elle n'est pas appliquée, sinon null.
import { describe, expect, it } from 'vitest';
import { saisirMois } from '../src/plan-de-charge/periode.js';

describe('Saisie du mois de départ (D-405)', () => {
  it('MDS-1 : valeur incomplète : brouillon gardé tel quel, rien à appliquer', () => {
    for (const v of ['2026-0', '2026', '', '2026-1', '2', '202']) {
      expect(saisirMois(v)).toEqual({ brouillon: v, appliquer: null });
    }
  });

  it('MDS-2 : mois complet valide : rien à garder, valeur à appliquer', () => {
    for (const v of ['2027-03', '2000-01', '2099-12']) {
      expect(saisirMois(v)).toEqual({ brouillon: null, appliquer: v });
    }
  });

  it('MDS-3 : mois complet hors bornes ou impossible : brouillon gardé, rien à appliquer', () => {
    for (const v of ['1999-12', '2100-01', '2026-13', '2026-00', 'abcd-ef']) {
      expect(saisirMois(v)).toEqual({ brouillon: v, appliquer: null });
    }
  });
});
