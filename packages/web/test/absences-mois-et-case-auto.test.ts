// Voie rapide absences-mois-et-case-auto (D-424) : AMO-1, AMO-2, IAW-5. Valeurs recopiées des décisions du porteur du
// 2026-12-11 (titre « Décembre 2026 », bornes 2000-01 à 2099-12, case « Imputation automatique » cochable seule).
import { describe, expect, it } from 'vitest';
import { MOIS_MAX, MOIS_MIN, moisSaisi, titreMois } from '../src/absences/grille';
import { changerAuto, choisirModeAuto, corpsAutoCreation, type EtatAuto } from '../src/chargeTaux';

describe('onglet Absences, titre et « Aller au mois » (D-424)', () => {
  it('AMO-1 : titre du mois avec majuscule initiale', () => {
    expect(titreMois('2026-12')).toBe('Décembre 2026');
    expect(titreMois('2027-01')).toBe('Janvier 2027');
  });

  it('AMO-2 : valeur saisie : mois valide ou null (vide, hors bornes, mal formée)', () => {
    expect([MOIS_MIN, MOIS_MAX]).toEqual(['2000-01', '2099-12']);
    expect(moisSaisi('2027-06')).toBe('2027-06');
    expect(moisSaisi('2000-01')).toBe('2000-01');
    expect(moisSaisi('2099-12')).toBe('2099-12');
    expect(moisSaisi('')).toBeNull();
    expect(moisSaisi('1999-12')).toBeNull();
    expect(moisSaisi('2100-01')).toBeNull();
    expect(moisSaisi('2027-13')).toBeNull();
    expect(moisSaisi('2027-6')).toBeNull();
  });
});

describe('case « Imputation automatique » cochable seule (D-424, SPEC §4 point 41)', () => {
  const vide: EtatAuto = { depuisTaux: false, auto: false, mode: 'taux' };

  it('IAW-5 : cocher donne « Taux fixe » et charge depuis le taux ; décocher ; deux gestes vers « Temps restant »', () => {
    const coche = changerAuto(vide, true);
    expect(coche).toEqual({ depuisTaux: true, auto: true, mode: 'taux' });
    expect(corpsAutoCreation(coche)).toEqual({
      imputation_auto: true,
      imputation_auto_mode: 'taux',
    });
    // décocher : le mode revient à « Taux fixe », la charge depuis le taux garde sa valeur
    expect(changerAuto(coche, false)).toEqual({ depuisTaux: true, auto: false, mode: 'taux' });
    expect(changerAuto({ depuisTaux: false, auto: true, mode: 'reste' }, false)).toEqual({
      depuisTaux: false,
      auto: false,
      mode: 'taux',
    });
    // deux gestes : la case, puis le bouton « Temps restant »
    const reste = choisirModeAuto(changerAuto(vide, true), 'reste');
    expect(reste).toEqual({ depuisTaux: false, auto: true, mode: 'reste' });
    expect(corpsAutoCreation(reste)).toEqual({
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
    // revenir à « Taux fixe » recoche la charge depuis le taux
    expect(choisirModeAuto(reste, 'taux')).toEqual({ depuisTaux: true, auto: true, mode: 'taux' });
  });
});
