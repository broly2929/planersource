// Onglet « Occupation » de Pilotage (SPEC §12.9, D-527) : taux d'occupation et personnes sans activité, à partir des
// données fines de `GET /api/charge`. Fonctions pures, aucune dépendance au DOM.
import type { ChargeFine } from '../../../api/src/charge/regroupement';
import { formaterJours } from '../gantt/vendu';
import { t } from '../langue';
import { parametresPlan, type FiltreEquipe } from './logique';

/** Charge et disponible d'un mois, ou de la période, en jours. */
export interface CaseOccupation {
  charge: number;
  disponible: number;
}

export interface PersonneOccupation {
  id: number;
  nom: string;
  /** Un élément par mois, puis la période. */
  cases: CaseOccupation[];
}

export interface GroupeOccupation {
  cases: CaseOccupation[];
  /** Noms des personnes sans activité (point 3), par mois, puis sur la période. */
  sansActivite: string[][];
}

export interface EquipeOccupation extends GroupeOccupation {
  /** null : « Sans équipe ». */
  id: number | null;
  nom: string;
  personnes: PersonneOccupation[];
}

export interface Occupation {
  mois: string[];
  equipes: EquipeOccupation[];
  total: GroupeOccupation;
}

/** Sommes en centièmes : les jours ont deux décimales au plus. */
const centi = (jours: number): number => Math.round(jours * 100);

const sommer = (cases: CaseOccupation[]): CaseOccupation => ({
  charge: cases.reduce((s, c) => s + centi(c.charge), 0) / 100,
  disponible: cases.reduce((s, c) => s + centi(c.disponible), 0) / 100,
});

const sansCharge = (c: CaseOccupation): boolean => c.disponible > 0 && c.charge === 0;

function grouper(personnes: PersonneOccupation[], colonnes: number): GroupeOccupation {
  const rangs = Array.from({ length: colonnes }, (_, i) => i);
  return {
    cases: rangs.map((i) => sommer(personnes.map((p) => p.cases[i]!))),
    sansActivite: rangs.map((i) =>
      personnes.filter((p) => sansCharge(p.cases[i]!)).map((p) => p.nom),
    ),
  };
}

/** Tableau de l'onglet (points 2 à 4) : personnes actives seulement, dans l'ordre de l'API. */
export function construireOccupation(
  fines: ChargeFine,
  equipes: { id: number; nom: string }[],
): Occupation {
  const { mois } = fines;
  const rang = new Map(mois.map((m, i) => [m, i]));
  const personnes = new Map(
    fines.ressources
      .filter((r) => r.actif)
      .map((r) => [r.ressource_id, { ...r, mois: mois.map(() => ({ charge: 0, disponible: 0 })) }]),
  );
  for (const d of fines.disponibles) {
    const c = personnes.get(d.ressource_id)?.mois[rang.get(d.mois)!];
    if (c) c.disponible = d.disponible;
  }
  for (const l of fines.lignes) {
    const c = personnes.get(l.ressource_id)?.mois[rang.get(l.mois)!];
    if (c) c.charge = (centi(c.charge) + centi(l.planifie) + centi(l.reel)) / 100;
  }
  const noms = new Map(equipes.map((e) => [e.id, e.nom]));
  const parEquipe = new Map<number | null, PersonneOccupation[]>();
  for (const p of personnes.values()) {
    // équipe absente de la liste (non lue) : « Sans équipe », plutôt qu'une ligne sans nom
    const id = p.equipe_id !== null && noms.has(p.equipe_id) ? p.equipe_id : null;
    const groupe = parEquipe.get(id) ?? [];
    groupe.push({ id: p.ressource_id, nom: p.nom, cases: [...p.mois, sommer(p.mois)] });
    parEquipe.set(id, groupe);
  }
  const cle = (id: number | null) => (id === null ? '' : noms.get(id)!.toLowerCase());
  const ordre = [...parEquipe.keys()].sort((a, b) => {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    return cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : a - b;
  });
  return {
    mois,
    equipes: ordre.map((id) => {
      const membres = parEquipe.get(id)!;
      return {
        id,
        nom: id === null ? t('Sans équipe') : noms.get(id)!,
        personnes: membres,
        ...grouper(membres, mois.length + 1),
      };
    }),
    total: grouper([...parEquipe.values()].flat(), mois.length + 1),
  };
}

/** Texte, `title` et surcharge d'une case de taux (point 2). */
export function caseTaux(c: CaseOccupation): { texte: string; titre: string; surcharge: boolean } {
  const [charge, disponible] = [centi(c.charge), centi(c.disponible)];
  const texte =
    disponible > 0
      ? t('{0} %', Math.round((charge * 100) / disponible))
      : charge > 0
        ? t('Surcharge')
        : '—';
  return {
    texte,
    titre: t(
      'Charge {0} j, disponible {1} j',
      formaterJours(c.charge),
      formaterJours(c.disponible),
    ),
    surcharge: charge > disponible,
  };
}

export const adresseOccupation = (p: { debut: string; equipe: FiltreEquipe }): string =>
  `/pilotage?onglet=occupation&debut=${p.debut}${p.equipe === 'toutes' ? '' : `&equipe=${p.equipe}`}`;

/** Filtres de l'adresse (point 5) ; `corrige` : adresse à réécrire. */
export const parametresOccupation = (search: URLSearchParams, moisCourant: string) =>
  parametresPlan(search, moisCourant);
