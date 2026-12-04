import { describe, expect, it } from 'vitest';
import {
  adresseExportTableau,
  adressePilotage,
  parametresPilotage,
} from '../src/plan-de-charge/adresse.js';
import { ecrireColonnes, lireColonnes, retablirColonnes } from '../src/plan-de-charge/colonnes.js';

/*
 * Lot arretes-2 (D-339), écran (SPEC §12.7 points 8, 9 et 10), contrat :
 *   plan-de-charge/colonnes.ts :
 *     lireColonnes(stockage, regroupement, utilisateurId) → string[] : lu sous la clé
 *       `planersource.pilotage.colonnes.<ressource|projet>.<id>` (liste ordonnée d'identifiants) ; clé absente,
 *       valeur illisible ou stockage absent ou en panne : défaut du regroupement (COLONNES_DEFAUT) ;
 *       identifiant inconnu ou en double ignoré ; liste vide enregistrée : liste vide.
 *     ecrireColonnes(stockage, regroupement, utilisateurId, colonnes) : écrit ; stockage absent ou en panne : ignoré.
 *     retablirColonnes(stockage, regroupement, utilisateurId) : retire la clé de ce compte et de ce regroupement.
 *   plan-de-charge/adresse.ts :
 *     parametresPilotage(search, moisCourant, peutCout) → { onglet: 'charge' | 'ecarts', debut, equipe, affichage,
 *       regroupement, corrige }
 *     adressePilotage({ onglet, debut, equipe, affichage, regroupement }) → adresse canonique
 *     adresseExportTableau({ debut, equipe, affichage, regroupement, colonnes, arrete? }) → adresse de l'export
 */

function memoire(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    contenu: m,
  };
}
const enPanne = {
  getItem: (): string | null => {
    throw new Error('stockage indisponible');
  },
  setItem: (): void => {
    throw new Error('stockage indisponible');
  },
  removeItem: (): void => {
    throw new Error('stockage indisponible');
  },
};

describe('Colonnes du tableau de Pilotage : choix gardé (SPEC §12.7 point 8)', () => {
  it('ARW-1 : par compte et par regroupement, sous la clé du point 8 ; défaut ; valeurs invalides ignorées', () => {
    const s = memoire();
    expect(lireColonnes(s, 'ressource', 7)).toEqual([]);
    expect(lireColonnes(s, 'projet', 7)).toEqual(['mesure.total']);
    ecrireColonnes(s, 'projet', 7, ['projet.otp', 'mesure.reste']);
    expect(JSON.parse(s.contenu.get('planersource.pilotage.colonnes.projet.7')!)).toEqual([
      'projet.otp',
      'mesure.reste',
    ]);
    expect(lireColonnes(s, 'projet', 7)).toEqual(['projet.otp', 'mesure.reste']);
    expect(lireColonnes(s, 'ressource', 7)).toEqual([]);
    expect(lireColonnes(s, 'projet', 8)).toEqual(['mesure.total']);
    ecrireColonnes(s, 'ressource', 7, ['ressource.equipe']);
    expect(s.contenu.has('planersource.pilotage.colonnes.ressource.7')).toBe(true);
    expect(lireColonnes(s, 'ressource', 7)).toEqual(['ressource.equipe']);
    // Liste vide enregistrée : liste vide (pas le défaut).
    ecrireColonnes(s, 'projet', 7, []);
    expect(lireColonnes(s, 'projet', 7)).toEqual([]);
    // Identifiant inconnu ou en double ignoré.
    s.contenu.set(
      'planersource.pilotage.colonnes.projet.9',
      JSON.stringify(['x', 'projet.code', 'projet.code', 4, 'mesure.reste']),
    );
    expect(lireColonnes(s, 'projet', 9)).toEqual(['projet.code', 'mesure.reste']);
    // Valeur illisible, stockage absent ou en panne : défaut, aucune erreur.
    for (const brut of ['', '{', 'null', '"projet.code"', '{"a":1}', '42']) {
      s.contenu.set('planersource.pilotage.colonnes.projet.5', brut);
      expect(lireColonnes(s, 'projet', 5), brut).toEqual(['mesure.total']);
    }
    expect(lireColonnes(null, 'projet', 5)).toEqual(['mesure.total']);
    expect(lireColonnes(enPanne, 'ressource', 5)).toEqual([]);
    expect(() => ecrireColonnes(enPanne, 'projet', 5, ['projet.code'])).not.toThrow();
    expect(() => ecrireColonnes(null, 'projet', 5, ['projet.code'])).not.toThrow();
  });

  it('ARW-2 : « Rétablir l’affichage par défaut » retire la clé de ce compte et de ce regroupement seulement', () => {
    const s = memoire();
    ecrireColonnes(s, 'projet', 7, ['projet.otp']);
    ecrireColonnes(s, 'ressource', 7, ['ressource.equipe']);
    ecrireColonnes(s, 'projet', 8, ['projet.code']);
    retablirColonnes(s, 'projet', 7);
    expect(s.contenu.has('planersource.pilotage.colonnes.projet.7')).toBe(false);
    expect(lireColonnes(s, 'projet', 7)).toEqual(['mesure.total']);
    expect(lireColonnes(s, 'ressource', 7)).toEqual(['ressource.equipe']);
    expect(lireColonnes(s, 'projet', 8)).toEqual(['projet.code']);
    expect(() => retablirColonnes(enPanne, 'projet', 7)).not.toThrow();
    expect(() => retablirColonnes(null, 'projet', 7)).not.toThrow();
  });
});

describe('Adresse du tableau de Pilotage (SPEC §12.7 points 9 et 10)', () => {
  const q = (s: string) => new URLSearchParams(s);
  const courant = '2026-11';

  it('ARW-3 : valeurs par défaut, corrections, anciennes adresses, droit de Coût', () => {
    expect(parametresPilotage(q(''), courant, true)).toEqual({
      onglet: 'charge',
      debut: courant,
      equipe: 'toutes',
      affichage: 'charge',
      regroupement: 'ressource',
      arrete: null,
      corrige: true,
    });
    const complete = 'onglet=charge&debut=2027-01&equipe=3&affichage=cout&regroupement=projet';
    expect(parametresPilotage(q(complete), courant, true)).toEqual({
      onglet: 'charge',
      debut: '2027-01',
      equipe: 3,
      affichage: 'cout',
      regroupement: 'projet',
      arrete: null,
      corrige: false,
    });
    expect(
      parametresPilotage(
        q('onglet=ecarts&debut=2027-01&affichage=charge&regroupement=ressource'),
        courant,
        true,
      ),
    ).toMatchObject({ onglet: 'ecarts', corrige: false });
    // Valeurs inconnues : défaut, corrigé.
    for (const mauvais of [
      'onglet=autre&debut=2027-01&affichage=charge&regroupement=ressource',
      'onglet=charge&debut=2027-01&affichage=autre&regroupement=ressource',
      'onglet=charge&debut=2027-01&affichage=charge&regroupement=autre',
      'onglet=charge&debut=2027-13&affichage=charge&regroupement=ressource',
      'onglet=charge&debut=2027-01&equipe=abc&affichage=charge&regroupement=ressource',
    ]) {
      expect(parametresPilotage(q(mauvais), courant, true).corrige, mauvais).toBe(true);
    }
    expect(
      parametresPilotage(
        q('onglet=charge&debut=2027-01&affichage=autre&regroupement=autre'),
        courant,
        true,
      ),
    ).toMatchObject({ affichage: 'charge', regroupement: 'ressource' });
    // `affichage=cout` sans droit : `charge`, corrigé.
    expect(parametresPilotage(q(complete), courant, false)).toMatchObject({
      affichage: 'charge',
      regroupement: 'projet',
      corrige: true,
    });
    // Anciennes adresses : `onglet=couts` → charge + cout (sans droit : charge) ; `vue` retiré.
    expect(parametresPilotage(q('onglet=couts&debut=2027-01'), courant, true)).toMatchObject({
      onglet: 'charge',
      affichage: 'cout',
      corrige: true,
    });
    expect(parametresPilotage(q('onglet=couts&debut=2027-01'), courant, false)).toMatchObject({
      onglet: 'charge',
      affichage: 'charge',
      corrige: true,
    });
    expect(
      parametresPilotage(
        q(
          'onglet=charge&debut=2027-01&vue=detail-activite&affichage=charge&regroupement=ressource',
        ),
        courant,
        true,
      ),
    ).toMatchObject({ onglet: 'charge', regroupement: 'ressource', corrige: true });
  });

  it('ARW-4 : adresse canonique et adresse de l’export (colonnes affichées, vendu en Coût seulement)', () => {
    const base = { debut: '2027-01', equipe: 'toutes' as const, regroupement: 'projet' as const };
    expect(adressePilotage({ ...base, onglet: 'charge', affichage: 'cout' })).toBe(
      '/pilotage?onglet=charge&debut=2027-01&affichage=cout&regroupement=projet',
    );
    expect(adressePilotage({ ...base, onglet: 'ecarts', equipe: 7, affichage: 'charge' })).toBe(
      '/pilotage?onglet=ecarts&debut=2027-01&equipe=7&affichage=charge&regroupement=projet',
    );
    expect(
      adressePilotage({ ...base, onglet: 'charge', equipe: 'aucune', affichage: 'charge' }),
    ).toBe(
      '/pilotage?onglet=charge&debut=2027-01&equipe=aucune&affichage=charge&regroupement=projet',
    );
    const colonnes = ['projet.otp', 'mesure.vendu', 'mesure.reste', 'mesure.ecart_terminaison'];
    expect(adresseExportTableau({ ...base, affichage: 'charge', colonnes })).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=projet.otp,mesure.reste',
    );
    expect(adresseExportTableau({ ...base, equipe: 3, affichage: 'cout', colonnes })).toBe(
      '/api/pilotage/export?debut=2027-01&equipe=3&affichage=cout&regroupement=projet&colonnes=projet.otp,mesure.vendu,mesure.reste,mesure.ecart_terminaison',
    );
    expect(adresseExportTableau({ ...base, affichage: 'charge', colonnes: [] })).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet',
    );
    expect(
      adresseExportTableau({ ...base, affichage: 'charge', colonnes: ['mesure.total'], arrete: 4 }),
    ).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.total&arrete=4',
    );
  });
});
