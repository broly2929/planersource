// Lot libelles (D-400 ; SPEC §8 « Paramètres (param, D-374) » point 10 c) : LIBW-3 et LIBW-4. Fonctions pures qui portent
// les libellés renommables dans les écrans. Valeurs : défauts du point 10 ; « Actual » et « ETC » : demande du porteur.
// Contrat (phase verte) :
//   - `libelles.ts` (web) : `libellesDe(parametres)` : les trois libellés effectifs, défauts si absents ou incomplets ;
//   - `charge/tableau.ts` : `libelleColonne(id, n, libelles?)`, `colonnesProposees(affichage, finances, libelles?)`,
//     `lignesExport(tableau, colonnes, libelles?)` ; `libelleMenu` des colonnes dérivées suit les libellés ;
//   - `plan-de-charge/adresse.ts` : `optionsAffichage(peutCout, libelles?)` ;
//   - `gantt/disposition.ts` : `colonnesGantt(vue, libelles?)` : `COLONNES_GANTT[vue]` avec les titres des colonnes
//     `otp` (« Code d'imputation ») et `reste` (« Reste ») suivant les libellés ; identifiants inchangés.
import { describe, expect, it } from 'vitest';
import { libelleColonne, colonnesProposees } from '../../api/src/charge/tableau.js';
import { colonnesGantt, COLONNES_GANTT } from '../src/gantt/disposition.js';
import { libellesDe } from '../src/libelles.js';
import { optionsAffichage } from '../src/plan-de-charge/adresse.js';

const DEFAUTS = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
};
const ACTUAL = {
  realise: 'Actual',
  reste: 'ETC',
  code_imputation: 'OTP',
  terminaison: 'Terminaison',
};

describe('Libellés renommables côté écran (SPEC §8 point 10 c)', () => {
  it('LIBW-3-r1 : `libellesDe` et colonnes du tableau : « <Réalisé> à date », « <Reste> à faire », « Code d’imputation (effectif) » ; « Disponible (N mois) » inchangé', () => {
    expect(libellesDe(null)).toEqual(DEFAUTS);
    expect(libellesDe(undefined)).toEqual(DEFAUTS);
    expect(libellesDe({})).toEqual(DEFAUTS);
    expect(libellesDe({ libelles: null })).toEqual(DEFAUTS);
    expect(libellesDe({ libelles: { realise: 'Actual' } })).toEqual({
      ...DEFAUTS,
      realise: 'Actual',
    });
    expect(libellesDe({ libelles: ACTUAL })).toEqual(ACTUAL);

    // Défauts (aucun argument) : « OTP » affiché devient « Code d'imputation ».
    expect(libelleColonne('projet.otp')).toBe("Code d'imputation");
    expect(libelleColonne('activite.otp')).toBe("Code d'imputation effectif");
    expect(libelleColonne('mesure.realise')).toBe('Réalisé à date');
    expect(libelleColonne('mesure.reste')).toBe('Reste à faire');
    expect(libelleColonne('mesure.terminaison')).toBe('Terminaison');
    expect(libelleColonne('ressource.disponible', 6)).toBe('Disponible (6 mois)');
    // Renommés.
    expect(libelleColonne('projet.otp', 12, ACTUAL)).toBe('OTP');
    expect(libelleColonne('activite.otp', 12, ACTUAL)).toBe('OTP effectif');
    expect(libelleColonne('mesure.realise', 12, ACTUAL)).toBe('Actual à date');
    expect(libelleColonne('mesure.reste', 12, ACTUAL)).toBe('ETC à faire');
    expect(libelleColonne('ressource.ecart', 6, ACTUAL)).toBe('Écart (6 mois)');
    // Le menu « Colonnes » suit : libellé du menu des colonnes dérivées.
    const menu = (libelles?: typeof ACTUAL) =>
      Object.fromEntries(
        colonnesProposees('charge', true, libelles).map((c) => [c.id, c.libelleMenu]),
      );
    expect(menu()['mesure.realise']).toBe('Réalisé à date');
    expect(menu(ACTUAL)['mesure.realise']).toBe('Actual à date');
    expect(menu(ACTUAL)['mesure.reste']).toBe('ETC à faire');
    expect(menu(ACTUAL)['projet.otp']).toBe('OTP');
    expect(menu(ACTUAL)['activite.otp']).toBe('OTP effectif');
    expect(menu(ACTUAL)['mesure.terminaison']).toBe('Terminaison');
    expect(menu(ACTUAL)['projet.debut']).toBe('Début planifié (projet)');
  });

  it('LIBW-4 : `optionsAffichage` et colonnes du Gantt suivent les libellés ; valeurs et identifiants inchangés', () => {
    expect(optionsAffichage(true)).toEqual([
      { value: 'charge', label: 'Charge' },
      { value: 'realise-reste', label: 'Réalisé / Reste' },
      { value: 'cout', label: 'Coût' },
    ]);
    expect(optionsAffichage(false, ACTUAL)).toEqual([
      { value: 'charge', label: 'Charge' },
      { value: 'realise-reste', label: 'Actual / ETC' },
    ]);
    const titres = (vue: 'projet' | 'accueil' | 'ressource', l?: typeof ACTUAL) =>
      Object.fromEntries(colonnesGantt(vue, l).map((c) => [c.id, c.titre]));
    expect(titres('projet').otp).toBe("Code d'imputation");
    expect(titres('accueil').otp).toBe("Code d'imputation");
    expect(titres('ressource').reste).toBe('Reste');
    expect(titres('projet', ACTUAL).otp).toBe('OTP');
    expect(titres('accueil', ACTUAL).otp).toBe('OTP');
    expect(titres('ressource', ACTUAL).reste).toBe('ETC');
    for (const vue of ['projet', 'accueil', 'ressource'] as const) {
      expect(colonnesGantt(vue, ACTUAL).map((c) => c.id)).toEqual(
        COLONNES_GANTT[vue].map((c) => c.id),
      );
      // Les autres titres ne changent pas.
      const autres = (l?: typeof ACTUAL) =>
        colonnesGantt(vue, l)
          .filter((c) => c.id !== 'otp' && c.id !== 'reste')
          .map((c) => c.titre);
      expect(autres(ACTUAL)).toEqual(autres());
    }
  });
});

describe('Libellé « Terminaison » côté écran (SPEC §8 point 10 c, modifié par D-402)', () => {
  it('LIBW-7 : `libellesDe` à quatre clés ; colonnes « EAC » et « Écart à EAC (j) » du tableau et du menu ; défauts inchangés ; « Coût à terminaison » du Gantt inchangé', () => {
    const EAC = { ...DEFAUTS, terminaison: 'Terminaison' } as const;
    expect(libellesDe(null)).toEqual(EAC);
    expect(libellesDe({})).toEqual(EAC);
    expect(libellesDe({ libelles: { terminaison: 'EAC' } })).toEqual({
      ...EAC,
      terminaison: 'EAC',
    });

    const renomme = { ...EAC, terminaison: 'EAC' };
    expect(libelleColonne('mesure.terminaison')).toBe('Terminaison');
    expect(libelleColonne('mesure.ecart_terminaison')).toBe('Écart à terminaison (j)');
    expect(libelleColonne('mesure.terminaison', 12, renomme)).toBe('EAC');
    expect(libelleColonne('mesure.ecart_terminaison', 12, renomme)).toBe('Écart à EAC (j)');
    expect(libelleColonne('mesure.realise', 12, renomme)).toBe('Réalisé à date');

    const menu = (libelles?: typeof renomme) =>
      Object.fromEntries(
        colonnesProposees('cout', true, libelles).map((c) => [c.id, c.libelleMenu]),
      );
    expect(menu()['mesure.terminaison']).toBe('Terminaison');
    expect(menu()['mesure.ecart_terminaison']).toBe('Écart à terminaison (j)');
    expect(menu(renomme)['mesure.terminaison']).toBe('EAC');
    expect(menu(renomme)['mesure.ecart_terminaison']).toBe('Écart à EAC (j)');
    // Le vocabulaire « Coût à terminaison » (phrase longue) ne suit pas le libellé.
    const gantt = colonnesGantt('projet', renomme).map((c) => c.titre);
    expect(gantt).not.toContain('Coût à EAC');
  });
});
