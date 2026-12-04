// Lot arretes-3 (D-341) : adresse de l'onglet « Arrêtés » (SPEC §12.7 points 10 et 13), ARW-5 et ARW-6.
// Contrat : `parametresPilotage(...)` accepte `onglet=arretes` (administrateur et chef seulement : `peutCout`) et
// renvoie `arrete: number | null` (entier > 0, conservé pour cet onglet seulement) ; `adressePilotage` ajoute
// `&arrete=<id>` en dernier pour cet onglet. Arrêté absent ou inconnu : choisi par l'écran après lecture de la liste.
import { describe, expect, it } from 'vitest';
import {
  adresseExportTableau,
  adressePilotage,
  parametresPilotage,
} from '../src/plan-de-charge/adresse.js';

const q = (s: string) => new URLSearchParams(s);
const courant = '2027-01';
const BASE = 'debut=2027-01&affichage=charge&regroupement=ressource';

describe("Adresse de l'onglet Arrêtés", () => {
  it('ARW-5 : onglet arretes et arrete lus ; sans droit : onglet charge, adresse corrigée ; arrete invalide ou hors onglet : retiré, corrigé', () => {
    expect(parametresPilotage(q(`onglet=arretes&${BASE}&arrete=12`), courant, true)).toMatchObject({
      onglet: 'arretes',
      arrete: 12,
      corrige: false,
    });
    expect(parametresPilotage(q(`onglet=arretes&${BASE}`), courant, true)).toMatchObject({
      onglet: 'arretes',
      arrete: null,
      corrige: false,
    });
    expect(parametresPilotage(q(`onglet=arretes&${BASE}&arrete=12`), courant, false)).toMatchObject(
      {
        onglet: 'charge',
        arrete: null,
        corrige: true,
      },
    );
    for (const brut of ['abc', '0', '-3', '1.5', '', '99999999999999999999']) {
      expect(
        parametresPilotage(q(`onglet=arretes&${BASE}&arrete=${brut}`), courant, true),
        brut,
      ).toMatchObject({
        onglet: 'arretes',
        arrete: null,
        corrige: true,
      });
    }
    expect(parametresPilotage(q(`onglet=charge&${BASE}&arrete=12`), courant, true)).toMatchObject({
      onglet: 'charge',
      arrete: null,
      corrige: true,
    });
    expect(parametresPilotage(q(`onglet=ecarts&${BASE}`), courant, true)).toMatchObject({
      onglet: 'ecarts',
      arrete: null,
      corrige: false,
    });
  });

  it("ARW-6 : adressePilotage porte arrete pour l'onglet arretes seulement ; adresseExportTableau le porte en dernier", () => {
    const p = {
      debut: '2027-01',
      equipe: 'toutes' as const,
      affichage: 'charge' as const,
      regroupement: 'ressource' as const,
    };
    expect(adressePilotage({ ...p, onglet: 'arretes', arrete: 12 })).toBe(
      '/pilotage?onglet=arretes&debut=2027-01&affichage=charge&regroupement=ressource&arrete=12',
    );
    expect(adressePilotage({ ...p, onglet: 'arretes', arrete: null })).toBe(
      '/pilotage?onglet=arretes&debut=2027-01&affichage=charge&regroupement=ressource',
    );
    expect(adressePilotage({ ...p, onglet: 'charge', arrete: 12 })).toBe(
      '/pilotage?onglet=charge&debut=2027-01&affichage=charge&regroupement=ressource',
    );
    expect(adresseExportTableau({ ...p, colonnes: ['mesure.total'], arrete: 12 })).toBe(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource&colonnes=mesure.total&arrete=12',
    );
  });
});
