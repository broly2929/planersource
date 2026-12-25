// Lot imbrication-3 (D-518) : écrans de l'enveloppe. IMW-1 à IMW-6. Valeurs recopiées de SPEC §5.6 « Enveloppe, écrans
// (imbrication-3, D-518) », cas IME-1 à IME-5 (enveloppe de 150 j).
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api';
import { bandeau, encart, enveloppeDe, type Enveloppe } from '../src/enveloppe';
import type { ElementGantt, LigneGantt } from '../src/gantt/GanttSvg';
import { lignesRepliables } from '../src/gantt/repli';
import { champsActivite } from '../src/saisieActivites';
import { texteRefusCode } from '../src/screens/projet/commun';

/** Enveloppe de 150 j ; seules les valeurs utiles au cas changent. */
const env = (champs: Partial<Enveloppe> = {}): Enveloppe => ({
  charge_commune: 150,
  charge_detail: 60,
  charge_propre: 90,
  charge_reelle: 0,
  reste_a_faire: 90,
  debut: '2027-01-04',
  fin: '2027-02-12',
  reste_a_detailler: 90,
  depassement: 0,
  ...champs,
});
const parts = (e: Enveloppe, reel: number) => bandeau(e, reel)?.parts.map((p) => [p.nom, p.jours]);

describe('Bandeau de l’enveloppe (IMW-1, IMW-8)', () => {
  it('IMW-1 : bilan et parts des cas IME-1 à IME-4', () => {
    expect(bandeau(env(), 0)).toMatchObject({
      titre: 'Enveloppe de 150 j',
      bilan: '60 j détaillés, 90 j à détailler',
    });
    expect(parts(env(), 0)).toEqual([
      ['Détail', 60],
      ['Non détaillé', 90],
    ]);

    const enCours = env({ charge_reelle: 18, reste_a_detailler: 72 });
    expect(bandeau(enCours, 48)?.bilan).toBe('48 j réalisés, 102 j à faire');
    expect(parts(enCours, 48)).toEqual([
      ['Réalisé', 48],
      ['Détail à faire', 30],
      ['Non détaillé à faire', 72],
    ]);

    const trop = env({ charge_detail: 165, reste_a_detailler: 0, depassement: 15 });
    expect(bandeau(trop, 0)?.bilan).toBe('165 j détaillés, 15 j de trop');
    expect(parts(trop, 0)).toEqual([
      ['Détail', 150],
      ['Dépassement', 15],
    ]);

    const seule = env({ charge_detail: 0, reste_a_detailler: 150 });
    expect(bandeau(seule, 0)?.bilan).toBe('150 j à détailler');
    expect(parts(seule, 0)).toEqual([['Non détaillé', 150]]);
  });

  it('IMW-8 : singulier sous 2 j ; rien sans charge commune ni sans suivi', () => {
    expect(bandeau(env({ charge_detail: 1, reste_a_detailler: 149 }), 0)?.bilan).toBe(
      '1 j détaillé, 149 j à détailler',
    );
    expect(
      bandeau(env({ charge_commune: null, reste_a_detailler: null, depassement: null }), 0),
    ).toBeNull();
    const sansSuivi = env();
    delete sansSuivi.reste_a_detailler;
    delete sansSuivi.depassement;
    expect(bandeau(sansSuivi, 0)).toBeNull();
  });
});

describe('Encart « Reste à détailler » (IMW-2, IMW-3)', () => {
  it('IMW-2 : IME-5, puis enveloppe déjà dépassée et charge non saisie', () => {
    expect(encart(env(), 20)).toEqual({
      titre: 'Reste à détailler : 90 j → 70 j',
      texte: '60 j déjà détaillés sur 150 j.',
      depasse: false,
    });
    expect(encart(env(), 100)).toEqual({
      titre: "Dépasse l'enveloppe de 10 j",
      texte: "L'enregistrement reste possible. Le drapeau sera affiché dans le Gantt.",
      depasse: true,
    });
    expect(encart(env(), 90)?.titre).toBe('Reste à détailler : 90 j → 0 j');
    expect(encart(env(), null)?.titre).toBe('Reste à détailler : 90 j');
    const trop = env({ charge_detail: 165, reste_a_detailler: 0, depassement: 15 });
    expect(encart(trop, null)?.titre).toBe("Dépasse l'enveloppe de 15 j");
    // charge réduite de 20 j : le dépassement est rattrapé
    expect(encart(trop, -20)?.titre).toBe('Reste à détailler : 0 j → 5 j');
    expect(encart(env({ charge_detail: 0.1, reste_a_detailler: 0.3 }), 0.1)?.titre).toBe(
      'Reste à détailler : 0,3 j → 0,2 j',
    );
    expect(encart(null, 5)).toBeNull();
    expect(encart(env({ charge_commune: null, reste_a_detailler: null }), 5)).toBeNull();
  });

  it('IMW-3 : enveloppe au-dessus d’une activité', () => {
    const x = { id: 1, parent_id: null, mode: 'EQUIPE', close: false, enveloppe: env() };
    const a = { id: 2, parent_id: 1, mode: 'ASAP', close: false };
    const b = { id: 3, parent_id: 2, mode: 'ASAP', close: false };
    const seul = { id: 4, parent_id: null, mode: 'ASAP', close: false };
    expect(enveloppeDe([x, a, b, seul], 3)).toEqual(env());
    expect(enveloppeDe([x, a, b, seul], 1)).toEqual(env());
    expect(enveloppeDe([x, a, b, seul], 4)).toBeNull();
    expect(enveloppeDe([x, a, b, seul], null)).toBeNull();
    expect(enveloppeDe([{ ...x, close: true }, a], 2)).toBeNull();
    // première sous-activité : pas encore d'enfant, rien de réalisé
    const feuille = {
      id: 5,
      parent_id: null,
      mode: 'EQUIPE',
      close: false,
      est_parent: false,
      charge_commune: 6,
      charge_reelle: 0,
    };
    expect(enveloppeDe([feuille], 5)).toMatchObject({
      charge_commune: 6,
      charge_detail: 0,
      reste_a_detailler: 6,
      depassement: 0,
    });
    expect(enveloppeDe([{ ...feuille, charge_reelle: 1 }], 5)).toBeNull();
    expect(enveloppeDe([{ ...feuille, mode: 'ASAP' }], 5)).toBeNull();
  });
});

describe('Lignes du Gantt (IMW-4)', () => {
  const el = (id: number, parent_id: number | null, enveloppe?: Enveloppe) =>
    ({
      id,
      parent_id,
      type: 'activite',
      nom: `E${id}`,
      ...(enveloppe ? { enveloppe } : {}),
    }) as ElementGantt;
  const lire = (elements: ElementGantt[], ...deplies: number[]) =>
    lignesRepliables(elements, new Set(deplies)).map((l: LigneGantt) => {
      if (l.genre === 'sous-projet') return 'sous-projet';
      return l.genre === 'part'
        ? `part ${l.element.id}`
        : `${l.element.id}${l.repliee ? ' repliée' : ''}`;
    });

  it('IMW-4 : repliée, dépliée, place et présence de « Part non détaillée »', () => {
    // 1 (2 (3), 4), 5 ; 1 est l'enveloppe
    const e = [el(1, null, env()), el(2, 1), el(3, 2), el(4, 1), el(5, null)];
    expect(lire(e)).toEqual(['1 repliée', '5']);
    expect(lire(e, 1)).toEqual(['1', '2', '4', 'part 1', '5']);
    expect(lire(e, 1, 2)).toEqual(['1', '2', '3', '4', 'part 1', '5']);
    // en dernier, et sous un parent ordinaire
    expect(lire([el(9, null), el(1, 9, env()), el(2, 1)], 9, 1)).toEqual(['9', '1', '2', 'part 1']);
    expect(lire([el(9, null), el(1, 9, env()), el(2, 1)])).toEqual(['9']);
    // ni charge ni dates à elle : pas de ligne ; imputée, tout détaillé : la ligne reste
    const vide = env({ charge_propre: 0, debut: null, fin: null });
    expect(lire([el(1, null, vide), el(2, 1)], 1)).toEqual(['1', '2']);
    expect(lire([el(1, null, { ...vide, debut: '2027-01-04' }), el(2, 1)], 1)).toEqual([
      '1',
      '2',
      'part 1',
    ]);
  });
});

describe('Dialogue et refus (IMW-5, IMW-6)', () => {
  it('IMW-5 : activité parente en « Charge d’équipe » : début et fin validés', () => {
    expect(champsActivite('EQUIPE', true)).toEqual({
      mode: false,
      debut: true,
      fin: true,
      duree: false,
      aideDuree: false,
    });
  });

  it('IMW-6 : textes des refus', () => {
    const refus = (code: string) =>
      texteRefusCode(new ApiError(422, 'Règle de planning non respectée', code), 'element');
    expect(refus('enveloppe_mode')).toBe(
      "Retirez d'abord les assignations : une activité parente ne les garde qu'en « Charge d'équipe ».",
    );
    expect(refus('enveloppe_imbriquee')).toBe(
      "Une seule enveloppe par branche : une activité parente porte déjà une charge d'équipe.",
    );
  });
});
