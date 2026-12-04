// Révision -r1 (D-271) : PEW-3 omettait `affichage` et `regroupement` de l'adresse (corrigée par la règle actuelle du point 10).
// Lot periode-2 (D-358 ; SPEC §12.7 points 32 à 34) : PEW-1 à PEW-7. Fonctions pures de la période du Pilotage.
// Contrat : `plan-de-charge/periode.ts` exporte
//   lirePeriode(debut, fin: string | null) → { fin: string | null, n, choix: '12' | '24' | '36' | 'perso', corrige }
//     (`fin` canonique : null pour 12 mois ; `corrige` vrai si l'adresse reçue n'est pas canonique) ;
//   finPourN(debut, n: 12 | 24 | 36) → string | null ; periodeValide(de, a) → boolean ;
//   decalerPeriode(debut, fin | null, sens: -1 | 1) → { debut, fin } ; peutDecalerPeriode(debut, fin | null) → { precedent, suivant } ;
//   libelleMenuColonne(def, n) → string.
// `adresse.ts` : `parametresPilotage` ajoute `fin` (absent si 12 mois) ; `adressePilotage` et `adresseExportTableau` reçoivent `fin?`.
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../../api/src/charge/tableau.js';
import {
  adresseExportTableau,
  adressePilotage,
  parametresPilotage,
} from '../src/plan-de-charge/adresse.js';
import {
  decalerPeriode,
  finPourN,
  libelleMenuColonne,
  lirePeriode,
  peutDecalerPeriode,
  periodeValide,
} from '../src/plan-de-charge/periode.js';

const q = (s: string) => new URLSearchParams(s);

describe('PEW-1 : lecture d’une période valide', () => {
  it('fin absent : 12 mois, rien à corriger', () => {
    expect(lirePeriode('2027-01', null)).toEqual({ fin: null, n: 12, choix: '12', corrige: false });
  });
  it('fin = debut + 11 : fin retiré, adresse corrigée', () => {
    expect(lirePeriode('2027-01', '2027-12')).toEqual({
      fin: null,
      n: 12,
      choix: '12',
      corrige: true,
    });
  });
  it('24 et 36 mois reconnus', () => {
    expect(lirePeriode('2027-01', '2028-12')).toEqual({
      fin: '2028-12',
      n: 24,
      choix: '24',
      corrige: false,
    });
    expect(lirePeriode('2027-01', '2029-12')).toEqual({
      fin: '2029-12',
      n: 36,
      choix: '36',
      corrige: false,
    });
  });
  it('autre période valide : Personnalisée', () => {
    for (const [fin, n] of [
      ['2027-01', 1],
      ['2027-02', 2],
      ['2028-06', 18],
      ['2029-11', 35],
    ] as const) {
      expect(lirePeriode('2027-01', fin)).toEqual({ fin, n, choix: 'perso', corrige: false });
    }
  });
});

describe('PEW-2 : lecture d’une période invalide', () => {
  it('invalide, inversé, plus de 36 mois, hors bornes : 12 mois, fin retiré', () => {
    for (const [debut, fin] of [
      ['2027-01', ''],
      ['2027-01', '2027-1'],
      ['2027-01', '2027-13'],
      ['2027-01', 'abc'],
      ['2027-03', '2027-02'],
      ['2027-01', '2030-01'],
      ['2099-01', '2100-01'],
      ['2027-01', '1999-12'],
    ] as const) {
      expect(lirePeriode(debut, fin), `${debut} ${fin}`).toEqual({
        fin: null,
        n: 12,
        choix: '12',
        corrige: true,
      });
    }
  });
});

describe('PEW-3-r1 : écriture de l’adresse', () => {
  it('finPourN', () => {
    expect(finPourN('2027-01', 12)).toBeNull();
    expect(finPourN('2027-01', 24)).toBe('2028-12');
    expect(finPourN('2027-06', 24)).toBe('2029-05');
    expect(finPourN('2027-01', 36)).toBe('2029-12');
  });
  const base = {
    onglet: 'charge' as const,
    debut: '2027-01',
    equipe: 'toutes' as const,
    affichage: 'charge' as const,
    regroupement: 'ressource' as const,
  };
  it('adressePilotage : fin seulement s’il est donné', () => {
    expect(adressePilotage(base)).toBe(
      '/pilotage?onglet=charge&debut=2027-01&affichage=charge&regroupement=ressource',
    );
    expect(adressePilotage({ ...base, fin: '2028-12' })).toBe(
      '/pilotage?onglet=charge&debut=2027-01&fin=2028-12&affichage=charge&regroupement=ressource',
    );
  });
  it('parametresPilotage : lit fin, le garde pour les trois onglets, corrige l’invalide', () => {
    for (const onglet of ['charge', 'arretes', 'ecarts']) {
      const p = parametresPilotage(
        q(`onglet=${onglet}&debut=2027-01&fin=2028-12&affichage=charge&regroupement=ressource`),
        '2027-01',
        true,
      );
      expect(p.fin, onglet).toBe('2028-12');
      expect(p.corrige, onglet).toBe(false);
    }
    const sans = parametresPilotage(
      q('onglet=charge&debut=2027-01&affichage=charge&regroupement=ressource'),
      '2027-01',
      true,
    );
    expect('fin' in sans).toBe(false);
    for (const fin of ['2030-01', '2026-12', '2027-13', '', '2027-12']) {
      const p = parametresPilotage(
        q(`onglet=charge&debut=2027-01&fin=${fin}&affichage=charge&regroupement=ressource`),
        '2027-01',
        true,
      );
      expect(p.corrige, fin).toBe(true);
      expect(p.fin, fin).toBeUndefined();
    }
  });
});

describe('PEW-4 : décalage d’un mois, N gardé', () => {
  it('décalage', () => {
    expect(decalerPeriode('2027-01', '2028-12', 1)).toEqual({ debut: '2027-02', fin: '2029-01' });
    expect(decalerPeriode('2027-01', '2029-12', -1)).toEqual({ debut: '2026-12', fin: '2029-11' });
    expect(decalerPeriode('2027-01', '2027-03', 1)).toEqual({ debut: '2027-02', fin: '2027-04' });
    expect(decalerPeriode('2027-12', null, 1)).toEqual({ debut: '2028-01', fin: null });
  });
  it('bornes 2000-01 et 2099-12 appliquées aux deux mois', () => {
    expect(peutDecalerPeriode('2000-01', '2001-12')).toEqual({ precedent: false, suivant: true });
    expect(peutDecalerPeriode('2000-02', '2002-01')).toEqual({ precedent: true, suivant: true });
    expect(peutDecalerPeriode('2098-01', '2099-12')).toEqual({ precedent: true, suivant: false });
    expect(peutDecalerPeriode('2099-12', '2099-12')).toEqual({ precedent: true, suivant: false });
  });
  it('sans fin : règle actuelle (debut seul)', () => {
    expect(peutDecalerPeriode('2000-01', null)).toEqual({ precedent: false, suivant: true });
    expect(peutDecalerPeriode('2099-12', null)).toEqual({ precedent: true, suivant: false });
    expect(peutDecalerPeriode('2099-11', null)).toEqual({ precedent: true, suivant: true });
  });
});

describe('PEW-5 : validation de « Personnalisée »', () => {
  it('valide de 1 à 36 mois', () => {
    expect(periodeValide('2027-01', '2027-01')).toBe(true);
    expect(periodeValide('2027-01', '2028-03')).toBe(true);
    expect(periodeValide('2027-01', '2029-12')).toBe(true);
    expect(periodeValide('2000-01', '2000-01')).toBe(true);
    expect(periodeValide('2099-12', '2099-12')).toBe(true);
  });
  it('invalide : vide, inversée, plus de 36 mois, hors bornes', () => {
    expect(periodeValide('2027-01', '')).toBe(false);
    expect(periodeValide('', '2027-06')).toBe(false);
    expect(periodeValide('2027-03', '2027-02')).toBe(false);
    expect(periodeValide('2027-01', '2030-01')).toBe(false);
    expect(periodeValide('1999-12', '2000-06')).toBe(false);
    expect(periodeValide('2099-12', '2100-01')).toBe(false);
    expect(periodeValide('2027-01', '2027-1')).toBe(false);
  });
});

describe('PEW-6 : libellés selon N', () => {
  const def = (id: string) => CATALOGUE.find((c) => c.id === id)!;
  it('Disponible et Écart portent N ; N = 12 inchangés', () => {
    expect(libelleMenuColonne(def('ressource.disponible'), 12)).toBe('Disponible (12 mois)');
    expect(libelleMenuColonne(def('ressource.ecart'), 12)).toBe('Écart (12 mois)');
    expect(libelleMenuColonne(def('ressource.disponible'), 24)).toBe('Disponible (24 mois)');
    expect(libelleMenuColonne(def('ressource.ecart'), 36)).toBe('Écart (36 mois)');
    expect(libelleMenuColonne(def('ressource.ecart'), 3)).toBe('Écart (3 mois)');
  });
  it('les autres libellés ne changent pas', () => {
    for (const c of CATALOGUE.filter(
      (x) => x.id !== 'ressource.disponible' && x.id !== 'ressource.ecart',
    )) {
      expect(libelleMenuColonne(c, 24), c.id).toBe(c.libelleMenu);
    }
    expect(libelleMenuColonne(def('mesure.total'), 36)).toBe('Total de la période');
  });
});

describe('PEW-7 : adresse de l’export', () => {
  const base = {
    debut: '2027-01',
    equipe: 'toutes' as const,
    affichage: 'charge' as const,
    regroupement: 'ressource' as const,
    colonnes: [],
  };
  it('fin donné : porté ; absent : adresse inchangée', () => {
    expect(adresseExportTableau(base)).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource',
    );
    expect(adresseExportTableau({ ...base, fin: '2028-12' })).toBe(
      '/api/pilotage/export?debut=2027-01&fin=2028-12&affichage=charge&regroupement=ressource',
    );
  });
});
