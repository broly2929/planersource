// Lot lisibilité (D-285, SPEC §6 « Lisibilité, D-285 ») : LIS-1 à LIS-6.
// Contrat (phase verte) :
//   - gantt/disposition : la colonne `code` n'existe plus dans la vue `accueil` ;
//   - projets/libelle : libellesProjets(projets) → Map<id, { texte, titre }> (nom seul, titre = code ; « nom (code) » si homonymes) ;
//   - plan-de-charge/logique : formaterCharge1(n) (1 décimale, virgule), cellulePlan arrondie à l'écran ;
//   - tauxEquipe : texteTauxEquipe(periodes, date) → « 400,00 € » ou « — ».
import { describe, expect, it } from 'vitest';
import {
  COLONNES_GANTT,
  colonnesAffichees,
  colonnesDuMenu,
  lireDisposition,
} from '../src/gantt/disposition';
import { libellesProjets } from '../src/projets/libelle';
import { cellulePlan, formaterCharge1 } from '../src/plan-de-charge/logique';
import { texteTauxEquipe } from '../src/tauxEquipe';

const NBSP = '\u00a0';

describe('LIS-1 : Accueil sans colonne Code, ordre fixe (SPEC §6 REX-6 point 7, modifié par D-285)', () => {
  it('colonnes par défaut et ordre complet', () => {
    expect(colonnesAffichees('accueil', {}, { vendu: true })).toEqual([
      'nom',
      'debut',
      'fin',
      'ressources',
    ]);
    const tout = Object.fromEntries(
      COLONNES_GANTT.accueil.filter((c) => !c.toujours).map((c) => [c.id, true]),
    );
    const ids = colonnesAffichees('accueil', { colonnes: tout }, { vendu: true });
    expect(ids).not.toContain('code');
    expect(ids.slice(0, 2)).toEqual(['nom', 'debut']);
    expect(ids.indexOf('fin')).toBeLessThan(ids.indexOf('charge'));
    const ordre = ['charge', 'avancement', 'reel', 'vendu', 'marge', 'drapeaux'].map((i) =>
      ids.indexOf(i),
    );
    expect(ordre).toEqual([...ordre].sort((a, b) => a - b));
    expect(ordre.every((i) => i >= 0)).toBe(true);
  });
  it('le menu « Colonnes » ne propose pas Code', () => {
    expect(colonnesDuMenu('accueil', { vendu: true }).map((c) => c.id)).not.toContain('code');
    expect(COLONNES_GANTT.accueil.map((c) => c.id)).not.toContain('code');
  });
  it("le Gantt d'un projet garde WBS", () => {
    expect(colonnesAffichees('projet', {}, { vendu: false })[0]).toBe('wbs');
  });
});

describe('LIS-2 : choix enregistré contenant Code, lu sans erreur', () => {
  it('code ignoré (colonnes et largeurs), le reste conservé', () => {
    const stockage = {
      getItem: () =>
        JSON.stringify({
          tableau: 420,
          colonnes: { code: true, charge: true },
          largeurs: { code: 90, nom: 150 },
        }),
    };
    expect(lireDisposition(stockage, 'accueil')).toEqual({
      tableau: 420,
      colonnes: { charge: true },
      largeurs: { nom: 150 },
    });
  });
});

describe('LIS-3 : libellesProjets (nom seul, code en infobulle, homonymes)', () => {
  it('nom seul, titre = code, même quand code et nom sont égaux', () => {
    const m = libellesProjets([
      { id: 1, code: 'P1', nom: 'Alpha' },
      { id: 2, code: 'Beta', nom: 'Beta' },
    ]);
    expect(m.get(1)).toEqual({ texte: 'Alpha', titre: 'P1' });
    expect(m.get(2)).toEqual({ texte: 'Beta', titre: 'Beta' });
  });
  it('deux projets de même nom : « nom (code) » pour ces lignes seulement', () => {
    const m = libellesProjets([
      { id: 1, code: 'P1', nom: 'Alpha' },
      { id: 2, code: 'P2', nom: 'Alpha' },
      { id: 3, code: 'P3', nom: 'Gamma' },
    ]);
    expect(m.get(1)?.texte).toBe('Alpha (P1)');
    expect(m.get(2)?.texte).toBe('Alpha (P2)');
    expect(m.get(3)?.texte).toBe('Gamma');
    expect(m.get(1)?.titre).toBe('P1');
  });
  it("le même projet répété n'est pas son propre homonyme", () => {
    const m = libellesProjets([
      { id: 1, code: 'P1', nom: 'Alpha' },
      { id: 1, code: 'P1', nom: 'Alpha' },
    ]);
    expect(m.get(1)?.texte).toBe('Alpha');
  });
});

describe('LIS-4 : formaterCharge1', () => {
  const cas: [number, string][] = [
    [1.26, '1,3'],
    [1.24, '1,2'],
    [1.25, '1,3'],
    [2.5, '2,5'],
    [3, '3'],
    [0, '0'],
    [0.04, '0'],
    [-0.26, '-0,3'],
    [-0.04, '0'],
  ];
  for (const [n, texte] of cas) {
    it(`${n} → ${texte}`, () => expect(formaterCharge1(n)).toBe(texte));
  }
});

describe("LIS-5 : cellulePlan arrondie à l'écran, calculs sur les valeurs non arrondies", () => {
  it("texte à 1 décimale, title à 2 décimales, surcharge sur l'écart non arrondi", () => {
    const c = cellulePlan({ charge: 3.26, disponible: 3.22, ecart: -0.04 });
    expect(c.texte).toBe('3,3');
    expect(c.titre).toBe('Charge 3,26 j, disponible 3,22 j, écart −0,04 j');
    expect(c.surcharge).toBe(true);
    expect(cellulePlan({ charge: 3.2, disponible: 3.26, ecart: 0.06 }).surcharge).toBe(false);
  });
});

describe('LIS-6 : texteTauxEquipe (SPEC §6 Lisibilité point 4)', () => {
  const periodes = [
    { debut: '2027-01-01', fin: '2027-03-31', montant: 400 },
    { debut: '2027-04-01', fin: null, montant: 450.5 },
  ];
  it('taux en vigueur formaté, « — » hors période et sans période', () => {
    expect(texteTauxEquipe(periodes, '2027-01-06')).toBe(`400,00${NBSP}€`);
    expect(texteTauxEquipe(periodes, '2027-06-01')).toBe(`450,50${NBSP}€`);
    expect(texteTauxEquipe(periodes, '2026-12-31')).toBe('—');
    expect(texteTauxEquipe([], '2027-01-06')).toBe('—');
  });
});
