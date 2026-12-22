// Lot rex-imputations (D-342) : PLS-3, CHF-2, CHF-3, CHF-5.
// Valeurs attendues recopiées de SPEC §7, section « Imputations : planifié, absences de la ressource,
// chemin des parents (rex-imputations, D-342) », points 3 et 6.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TableauFeuille } from '../src/imputations/TableauFeuille';
import type { JourFeuille, LigneFeuille } from '../src/imputations/logique';

type Ligne = LigneFeuille & {
  planifie_semaine: number;
  projet_nom: string;
  parents: { id: number; wbs: string; nom: string }[];
};

const JOURS: JourFeuille[] = [4, 5, 6, 7, 8, 9, 10].map((n) => ({
  jour: `2027-01-${String(n).padStart(2, '0')}`,
  capacite: n >= 9 ? 0 : 1,
  total: 0,
  depassement: false,
}));

let id = 0;
const ligne = (
  projet: [number, string, string],
  wbs: string,
  nom: string,
  parents: Ligne['parents'],
  planifie = 0,
): Ligne => {
  id += 1;
  return {
    assignation_id: id,
    projet_id: projet[0],
    projet_code: projet[1],
    projet_nom: projet[2],
    activite_id: 100 + id,
    activite_nom: nom,
    wbs,
    assignee: 9,
    reel_cumule: 0,
    reste: 0,
    modifiable: true,
    imputations: [],
    planifie_semaine: planifie,
    parents,
  };
};

const ALPHA: [number, string, string] = [1, 'CH1', 'Alpha'];
const BETA: [number, string, string] = [2, 'CH2', 'Beta'];
const phase = { id: 1, wbs: '1', nom: 'Phase' };
const lot = { id: 2, wbs: '2', nom: 'Lot' };
const sousLot = { id: 3, wbs: '2.1', nom: 'Sous-lot' };

const LIGNES: Ligne[] = [
  ligne(ALPHA, '1.1', 'Étude', [phase], 2.25),
  ligne(ALPHA, '1.2', 'Maquette', [phase], 0),
  ligne(ALPHA, '2.1.1', 'Test', [lot, sousLot], 3.25),
  ligne(BETA, '1', 'Réalisation', [], 0),
];

function rendre(lignes: Ligne[]): string {
  // total du lundi 04/01 : 2 jours pour une capacité de 1 (dépassement)
  const saisie: Record<number, { charges: Record<string, string> }> = Object.fromEntries(
    lignes.map((l) => [l.assignation_id, { charges: {} }]),
  );
  saisie[lignes[0]!.assignation_id]!.charges['2027-01-04'] = '1';
  saisie[lignes[1]!.assignation_id]!.charges['2027-01-04'] = '1';
  return renderToStaticMarkup(
    createElement(TableauFeuille, {
      lignes,
      jours: JOURS,
      saisie,
      erreurs: [],
      lectureSeule: false,
      aujourdhui: '2027-01-06',
      modifier: () => {},
    }),
  );
}

const entetes = (html: string) =>
  [...html.matchAll(/<th[^>]*scope="col"[^>]*>(.*?)<\/th>/g)].map((m) =>
    m[1]!.replace(/<[^>]+>/g, ''),
  );

const lignesChemin = (html: string) =>
  [...html.matchAll(/<tr[^>]*data-chemin="(projet|parent)"[^>]*>(.*?)<\/tr>/g)].map((m) => ({
    type: m[1]!,
    html: m[0]!,
    texte: m[2]!.replace(/<[^>]+>/g, ''),
  }));

describe('rex-imputations, tableau de la Feuille de temps (D-342)', () => {
  it('PLS-3 : en-têtes avec « Planifié (semaine) » (plus de « Assigné »), valeurs 2,25 et 0', () => {
    const html = rendre(LIGNES);
    const e = entetes(html);
    expect(e.slice(0, 4)).toEqual(['Projet', 'Activité', 'Planifié (semaine)', 'Réel cumulé']);
    expect(e).not.toContain('Assigné');
    expect(e[e.length - 1]).toBe('Reste à faire');
    const ligneEtude = html.match(/<tr[^>]*data-ligne-assignation="1"[^>]*>(.*?)<\/tr>/)![1]!;
    const cellules = [...ligneEtude.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map((m) =>
      m[1]!.replace(/<[^>]+>/g, ''),
    );
    expect(cellules.slice(0, 4)).toEqual(['CH1', '1.1 Étude', '2,25', '0']);
    const ligneMaquette = html.match(/<tr[^>]*data-ligne-assignation="2"[^>]*>(.*?)<\/tr>/)![1]!;
    expect(ligneMaquette.replace(/<[^>]+>/g, '|')).toContain('|0|');
    expect(html).not.toContain('>9<');
  });

  it('CHF-2 : ordre Alpha, 1 Phase, 1.1 Étude, 1.2 Maquette, 2 Lot, 2.1 Sous-lot, 2.1.1 Test, Beta, 1 Réalisation', () => {
    const html = rendre(LIGNES);
    const ordre = [...html.matchAll(/<tr([^>]*)>(.*?)<\/tr>/g)]
      .filter((m) => /data-chemin|data-ligne-assignation/.test(m[1]!))
      .map((m) => {
        const cellules = [...m[2]!.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map((c) =>
          c[1]!.replace(/<[^>]+>/g, ''),
        );
        return /data-chemin/.test(m[1]!) ? cellules[0]! : cellules[1]!;
      });
    expect(ordre).toEqual([
      'Alpha',
      '1 Phase',
      '1.1 Étude',
      '1.2 Maquette',
      '2 Lot',
      '2.1 Sous-lot',
      '2.1.1 Test',
      'Beta',
      '1 Réalisation',
    ]);
  });

  it('CHF-3 : lignes de chemin sans champ ni valeur, indentation croissante', () => {
    const html = rendre(LIGNES);
    const chemin = lignesChemin(html);
    expect(chemin.map((c) => c.texte)).toEqual([
      'Alpha',
      '1 Phase',
      '2 Lot',
      '2.1 Sous-lot',
      'Beta',
    ]);
    for (const c of chemin) {
      expect(c.html).not.toContain('<input');
      expect(c.html.match(/<t[dh]/g)!.length).toBe(1);
      expect(c.html).toMatch(/background|fond-sans-ressource/);
    }
    const retrait = (nom: string) => {
      const c = chemin.find((x) => x.texte === nom)!;
      return Number(c.html.match(/data-retrait="(\d+)"/)![1]);
    };
    expect(retrait('Alpha')).toBeLessThan(retrait('1 Phase'));
    expect(retrait('1 Phase')).toBeLessThan(retrait('2.1 Sous-lot'));
    expect(retrait('2 Lot')).toBe(retrait('1 Phase'));
    expect(retrait('2 Lot')).toBeLessThan(retrait('2.1 Sous-lot'));
    expect(retrait('Beta')).toBe(retrait('Alpha'));
  });

  it('CHF-5 : total, dépassement, nom accessible des cases et saisie inchangés', () => {
    const html = rendre(LIGNES);
    expect(html).toContain('aria-label="1.1 Étude, lun. 4 janv."');
    expect(html).toContain('aria-label="2.1.1 Test, mer. 6 janv."');
    expect(html).toContain('data-depassement-jour="2027-01-04"');
    expect(html).toContain('>Total<');
    expect((html.match(/<input/g) ?? []).length).toBe(LIGNES.length * 7);
    expect(html).toContain('title="CH1"');
  });
});
