// Lot regroupement-equipe (D-415) : écran, fonctions pures du front (SPEC §12.7 point 42 a, i, j, k). RGW-1 à RGW-3
// (docs/tests.md, section « Lot regroupement-equipe (D-415) »).
//   plan-de-charge/adresse.ts : parametresPilotage accepte `regroupement=equipe` hors onglet « Arrêtés » ;
//     optionsRegroupement(onglet) → options de la liste « Regroupement » ({ value, label }[]).
//   plan-de-charge/colonnes.ts : clé `planersource.pilotage.colonnes.equipe.<id>`, défaut vide.
import { describe, expect, it } from 'vitest';
import * as adresse from '../src/plan-de-charge/adresse.js';
import { ecrireColonnes, lireColonnes, retablirColonnes } from '../src/plan-de-charge/colonnes.js';
import { appliquerModele, type ModeleVue } from '../src/plan-de-charge/modeles-vue.js';
import type { Regroupement } from '../../api/src/charge/tableau.js';

const EQUIPE = 'equipe' as Regroupement;
const q = (s: string) => new URLSearchParams(s);

function memoire(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    contenu: m,
  };
}

describe('Adresse et liste « Regroupement » (SPEC §12.7 point 42 a, j)', () => {
  it('RGW-1 : `regroupement=equipe` gardé sur « Plan de charge » et « Analyse des écarts », ramené à `ressource` sur « Arrêtés »', () => {
    for (const onglet of ['charge', 'ecarts']) {
      const p = adresse.parametresPilotage(
        q(`onglet=${onglet}&debut=2027-01&affichage=charge&regroupement=equipe`),
        '2027-01',
        true,
      );
      expect(p.regroupement, onglet).toBe('equipe');
      expect(p.corrige, onglet).toBe(false);
      expect(adresse.adressePilotage(p)).toBe(
        `/pilotage?onglet=${onglet}&debut=2027-01&affichage=charge&regroupement=equipe`,
      );
    }
    const a = adresse.parametresPilotage(
      q('onglet=arretes&debut=2027-01&affichage=charge&regroupement=equipe&arrete=3'),
      '2027-01',
      true,
    );
    expect(a.regroupement).toBe('ressource');
    expect(a.corrige).toBe(true);
    expect(adresse.adressePilotage(a)).toBe(
      '/pilotage?onglet=arretes&debut=2027-01&affichage=charge&regroupement=ressource&arrete=3',
    );
    const inconnue = adresse.parametresPilotage(
      q('onglet=charge&debut=2027-01&affichage=charge&regroupement=Equipe'),
      '2027-01',
      true,
    );
    expect(inconnue.regroupement).toBe('ressource');
    expect(inconnue.corrige).toBe(true);
  });

  it('RGW-2 : options : « Plan de charge » trois regroupements, « Bilan à date » deux', () => {
    const options = (adresse as unknown as Record<string, (o: string) => unknown>)
      .optionsRegroupement;
    expect(typeof options).toBe('function');
    expect(options!('charge')).toEqual([
      { value: 'ressource', label: 'Par ressource' },
      { value: 'projet', label: 'Par projet' },
      { value: 'equipe', label: 'Par équipe' },
    ]);
    expect(options!('arretes')).toEqual([
      { value: 'ressource', label: 'Par ressource' },
      { value: 'projet', label: 'Par projet' },
    ]);
  });
});

describe('Colonnes, export et modèles « Par équipe » (SPEC §12.7 point 42 i, k)', () => {
  it('RGW-3 : clé de colonnes `equipe`, défaut vide ; export ; modèle appliqué', () => {
    const s = memoire({
      'planersource.pilotage.colonnes.ressource.7': '["mesure.total"]',
      'planersource.pilotage.colonnes.projet.7': '["projet.code"]',
    });
    expect(lireColonnes(s, EQUIPE, 7)).toEqual([]);
    ecrireColonnes(s, EQUIPE, 7, ['ressource.disponible', 'mesure.total']);
    expect(s.contenu.get('planersource.pilotage.colonnes.equipe.7')).toBe(
      '["ressource.disponible","mesure.total"]',
    );
    expect(lireColonnes(s, EQUIPE, 7)).toEqual(['ressource.disponible', 'mesure.total']);
    retablirColonnes(s, EQUIPE, 7);
    expect(lireColonnes(s, EQUIPE, 7)).toEqual([]);
    expect(lireColonnes(s, 'ressource', 7)).toEqual(['mesure.total']);
    expect(lireColonnes(s, 'projet', 7)).toEqual(['projet.code']);

    expect(
      adresse.adresseExportTableau({
        debut: '2027-01',
        equipe: 'toutes',
        affichage: 'charge',
        regroupement: EQUIPE,
        colonnes: ['ressource.disponible'],
      }),
    ).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=equipe&colonnes=ressource.disponible',
    );

    const modele: ModeleVue = {
      id: 1,
      nom: 'Équipes',
      affichage: 'charge',
      regroupement: EQUIPE,
      colonnes: [],
      equipe: null,
      cree_le: '2027-01-15T00:00:00Z',
      modifie_le: '2027-01-15T00:00:00Z',
    };
    expect(appliquerModele(modele, { peutCout: true, equipes: [] }).regroupement).toBe('equipe');
  });
});
