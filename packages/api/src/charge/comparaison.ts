/**
 * Bilan comparé à la situation en direct (SPEC §12.7 points 52 à 56, D-522) : réponse de l'API et tableau. Module PUR
 * (comme `tableau.ts`) : importé par l'API (export) et par le front. Aucun accès base, réseau, horloge ni DOM.
 */
import { TEXTES_FR, type Textes } from '../langue/textes.js';
import type { ResumeArrete } from './arrete-entrees.js';
import { libelleRessource } from './tableau.js';

/** Mesures d'une paire sur toute la vie, d'un côté de la comparaison (jours, puis montants). */
export interface MesuresComparees {
  realise: number;
  reste: number;
  terminaison: number;
  realise_cout: number;
  reste_cout: number;
  terminaison_cout: number;
  taux_manquant: boolean;
}

export interface LigneComparaison {
  projet_id: number;
  element_id: number;
  ressource_id: number;
  bilan: MesuresComparees;
  direct: MesuresComparees;
}

/** Réponse de `GET /api/arretes/:id/comparaison` (point 54), clés exactes ; listes dans l'ordre de l'écran. */
export interface LectureComparaison {
  arrete: ResumeArrete;
  /** Date du jour du serveur, AAAA-MM-JJ. */
  date_lecture: string;
  /** Monnaie du bilan. */
  monnaie: string;
  /** Monnaie de l'instance. */
  monnaie_directe: string;
  projets: { projet_id: number; code: string; nom: string }[];
  activites: { element_id: number; projet_id: number; wbs: string; nom: string }[];
  ressources: { ressource_id: number; nom: string; actif: boolean }[];
  lignes: LigneComparaison[];
}

export interface Comparee {
  bilan: number;
  direct: number;
  /** direct − bilan */
  ecart: number;
}

export interface LigneTableauComparaison {
  cle: string;
  parent: string | null;
  niveau: 'projet' | 'activite' | 'ressource';
  libelle: string;
  /** Réalisé, reste, terminaison. */
  mesures: [Comparee, Comparee, Comparee];
  taux_manquant: boolean;
}

export interface TableauComparaison {
  /** Projet, puis ses activités, chacune suivie de ses ressources. */
  lignes: LigneTableauComparaison[];
  /** Total de tout le bilan, lignes masquées comprises ; null sans aucune ligne. */
  total: [Comparee, Comparee, Comparee] | null;
  /** Une paire du total n'a pas de taux un jour au moins. */
  taux_manquant: boolean;
}

const centi = (n: number): number => Math.round(n * 100);

/** Réalisé, reste et terminaison d'un ensemble de paires, en jours ou en montants ; sommes en centièmes. */
export function comparer3(
  lignes: readonly LigneComparaison[],
  cout: boolean,
): [Comparee, Comparee, Comparee] {
  const de = (cle: 'realise' | 'reste' | 'terminaison'): Comparee => {
    const champ = cout ? (`${cle}_cout` as const) : cle;
    let bilan = 0;
    let direct = 0;
    for (const l of lignes) {
      bilan += centi(l.bilan[champ]);
      direct += centi(l.direct[champ]);
    }
    return { bilan: bilan / 100, direct: direct / 100, ecart: (direct - bilan) / 100 };
  };
  return [de('realise'), de('reste'), de('terminaison')];
}

/** Paire modifiée (point 56) : écart sur le réalisé ou le reste, en jours ou, en Coût, en montant. */
const modifiee = (l: LigneComparaison, cout: boolean): boolean =>
  l.bilan.realise !== l.direct.realise ||
  l.bilan.reste !== l.direct.reste ||
  (cout &&
    (l.bilan.realise_cout !== l.direct.realise_cout || l.bilan.reste_cout !== l.direct.reste_cout));

const manque = (lignes: readonly LigneComparaison[]): boolean =>
  lignes.some((l) => l.bilan.taux_manquant || l.direct.taux_manquant);

/**
 * Tableau projet → activité → ressource (point 56). `modifiees` : paires sans changement masquées ; les totaux d'une
 * ligne affichée restent ceux de toutes ses paires.
 */
export function construireComparaison(
  c: LectureComparaison,
  { cout, modifiees }: { cout: boolean; modifiees: boolean },
  textes: Textes = TEXTES_FR,
): TableauComparaison {
  const rang = new Map(c.ressources.map((r, i) => [r.ressource_id, i]));
  const nom = new Map(c.ressources.map((r) => [r.ressource_id, r]));
  const parActivite = new Map<string, LigneComparaison[]>();
  for (const l of c.lignes) {
    const cle = `${l.projet_id}:${l.element_id}`;
    const siennes = parActivite.get(cle);
    if (siennes) siennes.push(l);
    else parActivite.set(cle, [l]);
  }
  const activites = new Map<number, LectureComparaison['activites']>();
  for (const a of c.activites) {
    const siennes = activites.get(a.projet_id);
    if (siennes) siennes.push(a);
    else activites.set(a.projet_id, [a]);
  }
  const garder = (l: LigneComparaison): boolean => !modifiees || modifiee(l, cout);
  const lignes: LigneTableauComparaison[] = [];
  for (const p of c.projets) {
    const siennes = activites.get(p.projet_id) ?? [];
    const duProjet = siennes.flatMap(
      (a) => parActivite.get(`${p.projet_id}:${a.element_id}`) ?? [],
    );
    if (!duProjet.some(garder)) continue;
    const cleProjet = `p${p.projet_id}`;
    lignes.push({
      cle: cleProjet,
      parent: null,
      niveau: 'projet',
      libelle: `${p.code} · ${p.nom}`,
      mesures: comparer3(duProjet, cout),
      taux_manquant: manque(duProjet),
    });
    for (const a of siennes) {
      const paires = parActivite.get(`${p.projet_id}:${a.element_id}`) ?? [];
      const gardees = paires
        .filter(garder)
        .sort((x, y) => rang.get(x.ressource_id)! - rang.get(y.ressource_id)!);
      if (gardees.length === 0) continue;
      const cleActivite = `${cleProjet}a${a.element_id}`;
      lignes.push({
        cle: cleActivite,
        parent: cleProjet,
        niveau: 'activite',
        libelle: `${a.wbs} ${a.nom}`,
        mesures: comparer3(paires, cout),
        taux_manquant: manque(paires),
      });
      for (const l of gardees) {
        const r = nom.get(l.ressource_id)!;
        lignes.push({
          cle: `${cleActivite}r${l.ressource_id}`,
          parent: cleActivite,
          niveau: 'ressource',
          libelle: libelleRessource(r.nom, r.actif, textes),
          mesures: comparer3([l], cout),
          taux_manquant: manque([l]),
        });
      }
    }
  }
  return {
    lignes,
    total: c.lignes.length > 0 ? comparer3(c.lignes, cout) : null,
    taux_manquant: manque(c.lignes),
  };
}
