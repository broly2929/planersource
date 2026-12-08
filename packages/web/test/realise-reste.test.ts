// Lot realise-reste (D-399 ; SPEC §12.7 points 6, 8, 9, 19, 22 et 41) : RRW-1 à RRW-9. Fonctions pures du mode
// « Réalisé / Reste » : tableau, export, colonnes, adresse, modèles de vue, options de la bascule, entrées d'un arrêté.
// Contrat (phase verte) :
//   - `charge/tableau.ts` : `Affichage` accepte `'realise-reste'` ; `EntreeCharge.mois_jours?` ; `LigneTableau.moisReste?`
//     (cellules « Reste », `mois` portant les cellules « Réalisé ») ; `lignesExport` : deux colonnes par mois ;
//   - `plan-de-charge/adresse.ts` : `optionsAffichage(peutCout)` ;
//   - `charge/arrete-entrees.ts` : `entreesDepuisArrete` remplit `charge.mois_jours`.
import { describe, expect, it } from 'vitest';
import {
  colonnesExportValides,
  colonnesProposees,
  construireTableau,
  lignesExport,
  type Affichage,
  type EntreeCharge,
  type LigneTableau,
} from '../../api/src/charge/tableau.js';
import { entreesDepuisArrete, type LectureArrete } from '../../api/src/charge/arrete-entrees.js';
import {
  adresseExportTableau,
  adressePilotage,
  optionsAffichage,
  parametresPilotage,
} from '../src/plan-de-charge/adresse.js';
import { appliquerModele, type ModeleVue } from '../src/plan-de-charge/modeles-vue.js';

const MOIS = ['2027-01', '2027-02', '2027-03'];
const ALICE = 10;
const BOB = 11;

/** Jeu : Alice (P1 « 1 Analyse », P2 « 1 Dev »), Bob (P1 « 1 Analyse ») ; `reel` + `planifie` = réalisé + reste. */
function entree(avecSeparation = true): EntreeCharge {
  const ligne = (
    ressource_id: number,
    projet_id: number,
    element_id: number,
    mois: string,
    reel: number,
    planifie: number,
  ) => ({ ressource_id, projet_id, element_id, mois, reel, planifie });
  const jours = (
    ressource_id: number,
    projet_id: number,
    element_id: number,
    mois: string,
    realise: number,
    reste: number,
  ) => ({ ressource_id, projet_id, element_id, mois, realise, reste });
  return {
    mois: MOIS,
    date_lecture: '2027-02-20',
    ressources: [
      { ressource_id: ALICE, nom: 'Alice', actif: true, equipe_id: 5 },
      { ressource_id: BOB, nom: 'Bob', actif: true, equipe_id: null },
    ],
    projets: [
      { projet_id: 1, code: 'P1', nom: 'Projet un' },
      { projet_id: 2, code: 'P2', nom: 'Projet deux' },
    ].map((p) => ({
      parent_id: null,
      otp_effectif: null,
      chef: null,
      debut_planifie: null,
      fin_planifiee: null,
      clos: false,
      ...p,
    })),
    activites: [
      { element_id: 11, projet_id: 1, wbs: '1', nom: 'Analyse' },
      { element_id: 21, projet_id: 2, wbs: '1', nom: 'Dev' },
    ].map((a) => ({ otp_effectif: null, debut_planifie: null, fin_planifiee: null, ...a })),
    disponibles: [ALICE, BOB].flatMap((ressource_id) =>
      MOIS.map((mois) => ({ ressource_id, mois, disponible: 20 })),
    ),
    lignes: [
      ligne(ALICE, 1, 11, '2027-01', 1.25, 0),
      ligne(ALICE, 1, 11, '2027-02', 0, 0.5),
      ligne(ALICE, 2, 21, '2027-03', 0, 2),
      ligne(BOB, 1, 11, '2027-01', 0.75, 0.5),
    ],
    mesures: [],
    ...(avecSeparation
      ? {
          mois_jours: [
            jours(ALICE, 1, 11, '2027-01', 1.25, 0),
            jours(ALICE, 1, 11, '2027-02', 0, 0.5),
            jours(ALICE, 2, 21, '2027-03', 0, 2),
            jours(BOB, 1, 11, '2027-01', 0.75, 0.5),
          ],
        }
      : {}),
  };
}

const tableau = (
  affichage: Affichage,
  regroupement: 'ressource' | 'projet',
  charge: EntreeCharge = entree(),
) =>
  construireTableau({
    affichage,
    regroupement,
    charge,
    couts: null,
    equipes: [{ id: 5, nom: 'Dev' }],
    finances: false,
  });

const realise = (l: LigneTableau) => l.mois.map((m) => m.valeur);
const reste = (l: LigneTableau) => (l.moisReste ?? []).map((m) => m.valeur);
const ligne = (t: ReturnType<typeof tableau>, cle: string): LigneTableau =>
  t.lignes.find((l) => l.cle === cle) ?? t.total!;

describe('RRW-1 : tableau « Réalisé / Reste », « Par ressource »', () => {
  const t = tableau('realise-reste', 'ressource');

  it('aucune ligne « Disponible » ; mêmes lignes que le mode Charge', () => {
    expect(t.lignes.some((l) => l.niveau === 'disponible')).toBe(false);
    expect(t.lignes.map((l) => l.cle)).toEqual([
      'r:10',
      'r:10/p:1',
      'r:10/p:1/a:11',
      'r:10/p:2',
      'r:10/p:2/a:21',
      'r:11',
      'r:11/p:1',
      'r:11/p:1/a:11',
    ]);
    const charge = tableau('charge', 'ressource').lignes.filter((l) => l.niveau !== 'disponible');
    expect(t.lignes.map((l) => l.cle)).toEqual(charge.map((l) => l.cle));
  });

  it('cellules : 1 décimale à virgule, `title` à 2 décimales, case vide pour une valeur nulle', () => {
    const alice = ligne(t, 'r:10');
    expect(alice.mois.map((m) => m.texte)).toEqual(['1,3', '', '']);
    expect(alice.mois.map((m) => m.titre)).toEqual(['Réalisé 1,25 j', null, null]);
    expect(alice.moisReste!.map((m) => m.texte)).toEqual(['', '0,5', '2']);
    expect(alice.moisReste!.map((m) => m.titre)).toEqual([null, 'Reste 0,5 j', 'Reste 2 j']);
    const bob = ligne(t, 'r:11/p:1/a:11');
    expect(bob.mois.map((m) => m.texte)).toEqual(['0,8', '', '']);
    expect(bob.mois[0]!.titre).toBe('Réalisé 0,75 j');
    expect(bob.moisReste![0]!.titre).toBe('Reste 0,5 j');
    for (const l of t.lignes) {
      for (const c of [...l.mois, ...l.moisReste!]) {
        expect(c.alerte).toBe(false);
        expect(c.incomplet).toBe(false);
      }
    }
  });

  it('lignes agrégées : somme des lignes filles', () => {
    expect(realise(ligne(t, 'r:10'))).toEqual([1.25, 0, 0]);
    expect(reste(ligne(t, 'r:10'))).toEqual([0, 0.5, 2]);
    expect(realise(ligne(t, 'r:10/p:1'))).toEqual([1.25, 0, 0]);
    expect(reste(ligne(t, 'r:10/p:2'))).toEqual([0, 0, 2]);
    expect(reste(ligne(t, 'r:11'))).toEqual([0.5, 0, 0]);
  });

  it('le mode Charge n’a pas de cellules « Reste »', () => {
    expect(tableau('charge', 'ressource').lignes.every((l) => l.moisReste === undefined)).toBe(
      true,
    );
  });
});

describe('RRW-2 : tableau « Réalisé / Reste », « Par projet »', () => {
  const t = tableau('realise-reste', 'projet');
  const c = tableau('charge', 'projet');

  it('mêmes lignes que le mode Charge ; ligne « Total » = somme des lignes de projet', () => {
    expect(t.lignes.map((l) => l.cle)).toEqual(c.lignes.map((l) => l.cle));
    expect(realise(t.total!)).toEqual([2, 0, 0]);
    expect(reste(t.total!)).toEqual([0.5, 0.5, 2]);
    const p1 = ligne(t, 'p:1');
    const p2 = ligne(t, 'p:2');
    expect(realise(p1)).toEqual([2, 0, 0]);
    expect(reste(p1)).toEqual([0.5, 0.5, 0]);
    expect(reste(p2)).toEqual([0, 0, 2]);
  });

  it('réalisé + reste = valeur du mode Charge, ligne par ligne et mois par mois', () => {
    for (const l of [...t.lignes, t.total!]) {
      const ref = ligne(c, l.cle);
      l.mois.forEach((m, k) => {
        expect(Math.round((m.valeur + l.moisReste![k]!.valeur) * 100) / 100, `${l.cle} ${k}`).toBe(
          ref.mois[k]!.valeur,
        );
      });
    }
  });

  it('entrée sans séparation (`mois_jours` absent) : cellules vides, sans erreur', () => {
    const vide = tableau('realise-reste', 'projet', entree(false));
    expect(vide.lignes).toHaveLength(c.lignes.length);
    for (const l of vide.lignes) {
      expect(l.mois.map((m) => m.texte)).toEqual(['', '', '']);
      expect(l.moisReste!.map((m) => m.texte)).toEqual(['', '', '']);
    }
  });
});

describe('RRW-3 : export du tableau « Réalisé / Reste »', () => {
  it('en-têtes « MM/AAAA Réalisé » et « MM/AAAA Reste » ; valeurs numériques ; ni « Disponible » ni « Écart »', () => {
    const { entetes, lignes } = lignesExport(tableau('realise-reste', 'ressource'), []);
    expect(entetes).toEqual([
      'Ressource',
      'Projet',
      'Activité',
      '01/2027 Réalisé',
      '01/2027 Reste',
      '02/2027 Réalisé',
      '02/2027 Reste',
      '03/2027 Réalisé',
      '03/2027 Reste',
    ]);
    expect(lignes[0]).toEqual(['Alice', '', '', 1.25, 0, 0, 0.5, 0, 2]);
    expect(lignes).toHaveLength(8);
    expect(lignes.some((l) => l[1] === 'Disponible' || l[1] === 'Écart')).toBe(false);
  });

  it('colonnes choisies avant les mois ; « Par projet » avec « Total » absent du fichier', () => {
    const { entetes, lignes } = lignesExport(tableau('realise-reste', 'projet'), ['projet.code']);
    expect(entetes.slice(0, 4)).toEqual(['Projet', 'Activité', 'Ressource', 'Code']);
    expect(entetes).toHaveLength(4 + 6);
    expect(lignes[0]).toEqual(['P1 · Projet un', '', '', 'P1', 2, 0.5, 0, 0.5, 0, 0]);
  });
});

describe('RRW-4 : colonnes du mode « Réalisé / Reste »', () => {
  it('mêmes colonnes proposées que le mode Charge, aucune en euros', () => {
    for (const finances of [false, true]) {
      const ids = colonnesProposees('realise-reste', finances).map((c) => c.id);
      expect(ids).toEqual(colonnesProposees('charge', finances).map((c) => c.id));
      expect(ids).not.toContain('ressource.taux');
    }
  });

  it('export : colonnes en euros et charge vendue refusées, colonnes en jours acceptées', () => {
    expect(colonnesExportValides(['ressource.taux'], 'realise-reste')).toBe(false);
    expect(colonnesExportValides(['mesure.vendu'], 'realise-reste')).toBe(false);
    expect(colonnesExportValides(['mesure.ecart_terminaison'], 'realise-reste')).toBe(false);
    expect(
      colonnesExportValides(
        ['projet.code', 'mesure.total', 'ressource.disponible'],
        'realise-reste',
      ),
    ).toBe(true);
    expect(colonnesExportValides(['projet.code', 'projet.code'], 'realise-reste')).toBe(false);
  });
});

describe('RRW-5 : adresse du Pilotage', () => {
  const q = (s: string) => new URLSearchParams(s);
  const base = 'onglet=charge&debut=2027-01&regroupement=ressource';

  it('`affichage=realise-reste` gardé avec et sans droit au Coût, adresse non corrigée', () => {
    for (const peutCout of [false, true]) {
      const p = parametresPilotage(q(`${base}&affichage=realise-reste`), '2027-01', peutCout);
      expect(p.affichage).toBe('realise-reste');
      expect(p.corrige).toBe(false);
    }
  });

  it('`cout` sans droit et valeur inconnue : `charge`, adresse corrigée', () => {
    const sans = parametresPilotage(q(`${base}&affichage=cout`), '2027-01', false);
    expect(sans.affichage).toBe('charge');
    expect(sans.corrige).toBe(true);
    const inconnue = parametresPilotage(q(`${base}&affichage=realise`), '2027-01', true);
    expect(inconnue.affichage).toBe('charge');
    expect(inconnue.corrige).toBe(true);
    expect(parametresPilotage(q(`${base}&affichage=cout`), '2027-01', true).affichage).toBe('cout');
  });

  it('`adressePilotage` écrit la valeur', () => {
    expect(
      adressePilotage({
        onglet: 'charge',
        debut: '2027-01',
        equipe: 'toutes',
        affichage: 'realise-reste',
        regroupement: 'projet',
      }),
    ).toBe('/pilotage?onglet=charge&debut=2027-01&affichage=realise-reste&regroupement=projet');
  });
});

describe('RRW-6 : adresse de l’export en « Réalisé / Reste »', () => {
  it('porte le mode, `fin` et `arrete` ; charge vendue retirée', () => {
    expect(
      adresseExportTableau({
        debut: '2027-01',
        fin: '2027-03',
        equipe: 'toutes',
        affichage: 'realise-reste',
        regroupement: 'projet',
        colonnes: ['projet.code', 'mesure.vendu', 'mesure.ecart_terminaison', 'mesure.total'],
        arrete: 5,
      }),
    ).toBe(
      '/api/pilotage/export?debut=2027-01&fin=2027-03&affichage=realise-reste&regroupement=projet&colonnes=projet.code,mesure.total&arrete=5',
    );
  });
});

describe('RRW-7 : modèle de vue « Réalisé / Reste »', () => {
  const modele = (affichage: Affichage): ModeleVue => ({
    id: 1,
    nom: 'M',
    affichage,
    regroupement: 'projet',
    colonnes: ['projet.code'],
    equipe: null,
    cree_le: '2027-01-01T00:00:00Z',
    modifie_le: '2027-01-01T00:00:00Z',
  });

  it('appliqué tel quel sans droit au Coût ; `cout` sans droit : `charge`', () => {
    const contexte = { peutCout: false, equipes: [] };
    expect(appliquerModele(modele('realise-reste'), contexte).affichage).toBe('realise-reste');
    expect(appliquerModele(modele('cout'), contexte).affichage).toBe('charge');
    expect(appliquerModele(modele('cout'), { ...contexte, peutCout: true }).affichage).toBe('cout');
  });
});

describe('RRW-8 : options de la bascule « Afficher »', () => {
  it('« Charge », « Réalisé / Reste » et, avec le droit, « Coût », dans cet ordre', () => {
    expect(optionsAffichage(false)).toEqual([
      { value: 'charge', label: 'Charge' },
      { value: 'realise-reste', label: 'Réalisé / Reste' },
    ]);
    expect(optionsAffichage(true)).toEqual([
      { value: 'charge', label: 'Charge' },
      { value: 'realise-reste', label: 'Réalisé / Reste' },
      { value: 'cout', label: 'Coût' },
    ]);
  });
});

describe('RRW-9 : entrées d’un arrêté', () => {
  const lecture = {
    arrete: {
      id: 1,
      nom: 'Fév',
      date_arrete: '2027-02-15',
      cree_le: '',
      auteur: { id: 1, nom: 'A' },
    },
    mois: MOIS,
    ressources: [],
    projets: [],
    activites: [],
    disponibles: [],
    lignes: [
      {
        ressource_id: ALICE,
        projet_id: 1,
        element_id: 11,
        mois: '2027-02',
        realise: 1,
        realise_non_valide: 0,
        reste: 1.5,
        charge: 2.5,
        realise_cout: 0,
        realise_non_valide_cout: 0,
        reste_cout: 0,
        cout: 0,
        taux_manquant: false,
      },
      {
        ressource_id: BOB,
        projet_id: 1,
        element_id: 11,
        mois: '2027-03',
        realise: 0,
        realise_non_valide: 0,
        reste: 2,
        charge: 2,
        realise_cout: 0,
        realise_non_valide_cout: 0,
        reste_cout: 0,
        cout: 0,
        taux_manquant: false,
      },
    ],
    mesures: [],
  } as unknown as LectureArrete;

  it('`mois_jours` = `realise` et `reste` figés des `lignes`, sans recalcul', () => {
    expect(entreesDepuisArrete(lecture).charge.mois_jours).toEqual([
      {
        ressource_id: ALICE,
        projet_id: 1,
        element_id: 11,
        mois: '2027-02',
        realise: 1,
        reste: 1.5,
      },
      { ressource_id: BOB, projet_id: 1, element_id: 11, mois: '2027-03', realise: 0, reste: 2 },
    ]);
  });
});
