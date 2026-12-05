// Lot param-1 (D-376) : MON-6, monnaie de l'instance dans le tableau de Pilotage, mode Coût (SPEC §8 point 4).
// Valeurs : cellule « 1 000,00 € », `title` « Réalisé 400,00 €, reste 600,00 € », « Taux du jour » 400 (de ARC-1).
import { describe, expect, it } from 'vitest';
import { celluleColonne, construireTableau, type EntreeTableau } from '../src/charge/tableau.js';

const NBSP = '\u00a0';
const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

function entree(monnaie?: string): EntreeTableau {
  const charge = {
    mois: MOIS,
    date_lecture: '2027-02-15',
    ressources: [{ ressource_id: 1, nom: 'Alice', actif: true, equipe_id: 10 }],
    projets: [
      {
        projet_id: 1,
        code: 'PT',
        nom: 'Projet test',
        parent_id: null,
        debut_planifie: null,
        fin_planifiee: null,
        clos: false,
        otp_effectif: 'OTP-T',
        chef: 'C',
      },
    ],
    activites: [
      {
        element_id: 11,
        projet_id: 1,
        wbs: '1',
        nom: 'Conception',
        otp_effectif: 'OTP-T',
        debut_planifie: null,
        fin_planifiee: null,
        charge_vendue: 6,
      },
    ],
    disponibles: MOIS.map((mois) => ({ ressource_id: 1, mois, disponible: 20 })),
    lignes: [
      { ressource_id: 1, projet_id: 1, element_id: 11, mois: '2027-02', reel: 2, planifie: 0.5 },
    ],
    mesures: [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        realise: 2,
        realise_non_valide: 1,
        reste: 2.5,
        terminaison: 4.5,
      },
    ],
  };
  const couts = {
    mois: MOIS,
    date_lecture: '2027-02-15',
    lignes: [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        mois: '2027-02',
        realise: 400,
        realise_non_valide: 400,
        reste: 600,
        cout: 1000,
        taux_manquant: false,
      },
    ],
    mesures: [
      {
        ressource_id: 1,
        projet_id: 1,
        element_id: 11,
        realise: 400,
        realise_non_valide: 400,
        reste: 600,
        terminaison: 1000,
        taux_manquant: false,
      },
    ],
    taux_du_jour: [{ ressource_id: 1, montant: 400, source: 'equipe' as const }],
  };
  return {
    affichage: 'cout',
    regroupement: 'ressource',
    charge: charge as unknown as EntreeTableau['charge'],
    couts: couts as unknown as EntreeTableau['couts'],
    equipes: [{ id: 10, nom: 'Dev' }],
    finances: true,
    ...(monnaie === undefined ? {} : { monnaie }),
  };
}

function lire(monnaie?: string) {
  const t = construireTableau(entree(monnaie));
  const ligne = t.lignes.find((l) => l.niveau === 'ressource' && l.libelle === 'Alice')!;
  const cellule = ligne.mois[1]!;
  return {
    texte: cellule.texte,
    titre: cellule.titre,
    taux: celluleColonne(t, ligne, 'ressource.taux').texte,
  };
}

describe('Tableau de Pilotage : monnaie de l’instance (SPEC §8 point 4)', () => {
  it('MON-6 : symbole de l’instance dans les textes, les `title` et « Taux du jour » ; EUR inchangé', () => {
    const eur = {
      titre: `Réalisé 400,00${NBSP}€, reste 600,00${NBSP}€`,
      taux: `400,00${NBSP}€ (équipe)`,
    };
    // Sans monnaie, et avec EUR : le texte actuel, à l'octet.
    expect(lire()).toMatchObject({ titre: eur.titre, taux: eur.taux });
    expect(lire('EUR')).toEqual(lire());
    const usd = lire('USD');
    expect(usd.titre).toBe(`Réalisé 400,00${NBSP}$US, reste 600,00${NBSP}$US`);
    expect(usd.taux).toBe(`400,00${NBSP}$US (équipe)`);
    expect(usd.texte).toContain(`${NBSP}$US`);
    expect(usd.texte).not.toContain('€');
    expect(lire('PLN').taux).toBe(`400,00${NBSP}PLN (équipe)`);
  });
});
