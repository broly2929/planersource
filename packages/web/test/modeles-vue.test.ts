// Lot vues-2 (D-355) : modèles de vue du Pilotage, fonctions pures de l'écran (SPEC §12.7 points 22 et 23), MDW-1 à MDW-5.
// Contrat : `plan-de-charge/modeles-vue.ts` exporte
//   - `appliquerModele(modele, { peutCout, equipes })` → `ContenuVue` { affichage, regroupement, equipe: FiltreEquipe,
//     colonnes } (état effectif après neutralisations) ;
//   - `contenuCourant(contenu)` → corps d'écriture { affichage, regroupement, colonnes, equipe? } (`equipe` absente pour
//     « Toutes ») ;
//   - `estModifiee(reference, courant)` → booléen ;
//   - `texteRefusVue(erreur, geste)` → message exact (`geste` : 'ecriture' | 'suppression').
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import {
  appliquerModele,
  contenuCourant,
  estModifiee,
  texteRefusVue,
  type ContenuVue,
  type ModeleVue,
} from '../src/plan-de-charge/modeles-vue.js';

const modele = (suite: Partial<ModeleVue> = {}): ModeleVue => ({
  id: 7,
  nom: 'Ma vue',
  affichage: 'cout',
  regroupement: 'projet',
  colonnes: ['projet.code', 'mesure.total', 'projet.otp'],
  equipe: 3,
  cree_le: '2027-01-06T08:00:00.000Z',
  modifie_le: '2027-01-06T08:00:00.000Z',
  ...suite,
});
const DROITS = { peutCout: true, equipes: [3, 5] };

describe('MDW-1 : application d’un modèle', () => {
  it('écrit affichage, regroupement, équipe et colonnes dans l’ordre enregistré', () => {
    const m = modele();
    const c = appliquerModele(m, DROITS);
    expect(c).toEqual({
      affichage: 'cout',
      regroupement: 'projet',
      equipe: 3,
      colonnes: ['projet.code', 'mesure.total', 'projet.otp'],
    });
    expect(c.colonnes).not.toBe(m.colonnes);
  });
  it('équipe : `aucune` reste `aucune`, null devient « toutes »', () => {
    expect(appliquerModele(modele({ equipe: 'aucune' }), DROITS).equipe).toBe('aucune');
    expect(appliquerModele(modele({ equipe: null }), DROITS).equipe).toBe('toutes');
  });
  it('affichage Charge et regroupement « ressource » repris tels quels', () => {
    const c = appliquerModele(
      modele({ affichage: 'charge', regroupement: 'ressource', colonnes: [] }),
      DROITS,
    );
    expect([c.affichage, c.regroupement, c.colonnes]).toEqual(['charge', 'ressource', []]);
  });
});

describe('MDW-2 : neutralisations', () => {
  it('Coût sans droit au Coût : Charge, le reste inchangé', () => {
    const c = appliquerModele(modele(), { peutCout: false, equipes: [3] });
    expect(c).toEqual({
      affichage: 'charge',
      regroupement: 'projet',
      equipe: 3,
      colonnes: ['projet.code', 'mesure.total', 'projet.otp'],
    });
  });
  it('colonne non proposée (en euros, Charge) ou inconnue : gardée dans la liste', () => {
    const c = appliquerModele(
      modele({
        affichage: 'charge',
        colonnes: ['ressource.taux', 'colonne.inconnue', 'mesure.total'],
      }),
      DROITS,
    );
    expect(c.colonnes).toEqual(['ressource.taux', 'colonne.inconnue', 'mesure.total']);
  });
  it('équipe absente de la liste « Équipe » : « toutes » ; `aucune` toujours valable', () => {
    expect(appliquerModele(modele({ equipe: 99 }), DROITS).equipe).toBe('toutes');
    expect(appliquerModele(modele({ equipe: 5 }), DROITS).equipe).toBe(5);
    expect(
      appliquerModele(modele({ equipe: 'aucune' }), { peutCout: true, equipes: [] }).equipe,
    ).toBe('aucune');
  });
});

describe('MDW-3 : contenu courant enregistré', () => {
  const base: ContenuVue = {
    affichage: 'charge',
    regroupement: 'ressource',
    equipe: 'toutes',
    colonnes: [],
  };
  it('« Toutes » : clé `equipe` absente', () => {
    const corps = contenuCourant(base);
    expect(corps).toStrictEqual({
      affichage: 'charge',
      regroupement: 'ressource',
      colonnes: [],
    });
    expect('equipe' in corps).toBe(false);
  });
  it('`aucune` et identifiant d’équipe', () => {
    expect(contenuCourant({ ...base, equipe: 'aucune' }).equipe).toBe('aucune');
    expect(contenuCourant({ ...base, equipe: 4 }).equipe).toBe(4);
  });
  it('affichage effectif, regroupement et colonnes gardées dans l’ordre, non proposées comprises', () => {
    const corps = contenuCourant({
      affichage: 'charge',
      regroupement: 'projet',
      equipe: 'toutes',
      colonnes: ['ressource.taux', 'mesure.total', 'projet.code'],
    });
    expect(corps).toStrictEqual({
      affichage: 'charge',
      regroupement: 'projet',
      colonnes: ['ressource.taux', 'mesure.total', 'projet.code'],
    });
  });
});

describe('MDW-4 : état « (modifiée) »', () => {
  const ref: ContenuVue = {
    affichage: 'cout',
    regroupement: 'projet',
    equipe: 3,
    colonnes: ['projet.code', 'mesure.total'],
  };
  it('faux pour un contenu identique', () => {
    expect(estModifiee(ref, { ...ref, colonnes: [...ref.colonnes] })).toBe(false);
  });
  it('vrai si l’affichage, le regroupement, l’équipe ou les colonnes changent', () => {
    expect(estModifiee(ref, { ...ref, affichage: 'charge' })).toBe(true);
    expect(estModifiee(ref, { ...ref, regroupement: 'ressource' })).toBe(true);
    expect(estModifiee(ref, { ...ref, equipe: 5 })).toBe(true);
    expect(estModifiee(ref, { ...ref, equipe: 'toutes' })).toBe(true);
    expect(estModifiee(ref, { ...ref, colonnes: ['projet.code'] })).toBe(true);
    expect(estModifiee(ref, { ...ref, colonnes: ['mesure.total', 'projet.code'] })).toBe(true);
  });
  it('faux pour le mois de départ (hors contenu)', () => {
    const avecMois = { ...ref, debut: '2027-02' } as ContenuVue;
    expect(estModifiee(ref, avecMois)).toBe(false);
  });
  it('faux pour une neutralisation : la référence est le contenu appliqué', () => {
    const appliquee = appliquerModele(modele({ equipe: 99 }), { peutCout: false, equipes: [3] });
    expect(estModifiee(appliquee, { ...appliquee })).toBe(false);
    expect(appliquee.affichage).toBe('charge');
    expect(appliquee.equipe).toBe('toutes');
  });
});

describe('MDW-5 : textes des refus', () => {
  const refus = (status: number, code?: string) => new ApiError(status, 'x', code);
  it('écriture', () => {
    expect(texteRefusVue(refus(422, 'nom_existant'), 'ecriture')).toBe(
      'Vous avez déjà une vue de ce nom.',
    );
    expect(texteRefusVue(refus(422, 'plafond_atteint'), 'ecriture')).toBe(
      'Vous avez atteint le plafond de 50 vues : supprimez-en une pour en enregistrer une autre.',
    );
    expect(texteRefusVue(refus(404), 'ecriture')).toBe("Cette vue n'existe plus.");
    expect(texteRefusVue(refus(500), 'ecriture')).toBe("Impossible d'enregistrer la vue.");
    expect(texteRefusVue(new Error('réseau'), 'ecriture')).toBe("Impossible d'enregistrer la vue.");
  });
  it('suppression', () => {
    expect(texteRefusVue(refus(404), 'suppression')).toBe("Cette vue n'existe plus.");
    expect(texteRefusVue(refus(500), 'suppression')).toBe('Impossible de supprimer la vue.');
  });
});
