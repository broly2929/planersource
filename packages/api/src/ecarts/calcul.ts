/**
 * Planning de référence et écarts (D-325, SPEC §7 « Planning de référence et écarts », points 4 et 5) : calcul pur de
 * l'écart entre une version de référence et l'état actuel. Aucun accès base, réseau ni horloge.
 */

export type Etat = 'commune' | 'nouvelle' | 'retiree';

export interface ProjetCote {
  projet_id: number;
  code: string;
  nom: string;
}

export interface ElementCote {
  element_id: number;
  parent_id: number | null;
  projet_id: number;
  type: 'activite' | 'jalon';
  wbs: string;
  nom: string;
  /** Fin planifiée (activité) ou date planifiée (jalon), AAAA-MM-JJ ; null si absente. */
  fin: string | null;
}

export interface AssignationCote {
  element_id: number;
  charge: number;
}

/** Un côté de la comparaison : projets dans l'ordre de l'arborescence, éléments, assignations des feuilles. */
export interface Cote {
  projets: ProjetCote[];
  elements: ElementCote[];
  assignations: AssignationCote[];
}

export interface Calendrier {
  /** Jours travaillés ISO (1 = lundi … 7 = dimanche). */
  travailles: number[];
  /** Fériés AAAA-MM-JJ. */
  feries: string[];
}

export interface Valeurs {
  charge_reference: number | null;
  charge_actuelle: number | null;
  ecart_charge: number | null;
  ecart_pourcent: number | null;
  fin_reference: string | null;
  fin_actuelle: string | null;
  ecart_fin: number | null;
}

export type LigneElement = {
  element_id: number;
  type: 'activite' | 'jalon';
  wbs: string;
  nom: string;
  etat: Etat;
} & Valeurs;

export type LigneProjet = {
  projet_id: number;
  code: string;
  nom: string;
  etat: Etat;
} & Valeurs & { elements: LigneElement[] };

export interface Ecarts {
  projets: LigneProjet[];
}

const JOUR = 86_400_000;

/** Centièmes de jour : sommes exactes. */
const cents = (j: number): number => Math.round(j * 100);

/** Jours ouvrés signés entre la fin de référence (exclue) et la fin actuelle (incluse) ; null si une date manque. */
export function ecartJoursOuvres(
  reference: string | null,
  actuelle: string | null,
  calendrier: Calendrier,
): number | null {
  if (reference === null || actuelle === null) return null;
  const a = Date.parse(`${reference}T00:00:00Z`);
  const b = Date.parse(`${actuelle}T00:00:00Z`);
  if (a === b) return 0;
  const [debut, fin, signe] = a < b ? [a, b, 1] : [b, a, -1];
  // Sans boucle jour par jour (SEC-53) : semaines entières × jours travaillés, puis au plus 6 jours restants, moins
  // les fériés travaillés de l'intervalle.
  const isoDe = (t: number) => {
    const j = new Date(t).getUTCDay();
    return j === 0 ? 7 : j;
  };
  const jours = Math.round((fin - debut) / JOUR);
  const semaines = Math.floor(jours / 7);
  let n = semaines * new Set(calendrier.travailles).size;
  for (let t = debut + (semaines * 7 + 1) * JOUR; t <= fin; t += JOUR) {
    if (calendrier.travailles.includes(isoDe(t))) n += 1;
  }
  for (const f of new Set(calendrier.feries)) {
    const t = Date.parse(`${f}T00:00:00Z`);
    if (t > debut && t <= fin && calendrier.travailles.includes(isoDe(t))) n -= 1;
  }
  return signe * n;
}

/** Écart en % de la référence, arrondi à l'entier, moitié loin de zéro ; null si la référence vaut 0. */
export function ecartPourcent(ecart: number, reference: number): number | null {
  const r = Math.abs(cents(reference));
  if (r === 0) return null;
  const q = Math.abs(cents(ecart)) * 100;
  // Arrondi entier exact de q / r, moitié vers le haut (valeurs absolues).
  const v = Math.floor((2 * q + r) / (2 * r));
  return v === 0 ? 0 : Math.sign(ecart) * Math.sign(reference) * v;
}

interface Mesure {
  /** Charge en centièmes ; null pour un jalon. */
  charge: number | null;
  fin: string | null;
}

/** Charge de chaque élément d'un côté : feuille = somme de ses assignations ; parente = somme de ses feuilles. */
function mesures(cote: Cote): Map<number, Mesure> {
  const enfants = new Map<number, number[]>();
  for (const e of cote.elements) {
    if (e.parent_id !== null)
      enfants.set(e.parent_id, [...(enfants.get(e.parent_id) ?? []), e.element_id]);
  }
  const assigne = new Map<number, number>();
  for (const a of cote.assignations) {
    assigne.set(a.element_id, (assigne.get(a.element_id) ?? 0) + cents(a.charge));
  }
  const parId = new Map(cote.elements.map((e) => [e.element_id, e]));
  const charge = (id: number): number => {
    const fils = enfants.get(id);
    if (!fils || fils.length === 0) return assigne.get(id) ?? 0;
    return fils.filter((f) => parId.get(f)?.type === 'activite').reduce((s, f) => s + charge(f), 0);
  };
  return new Map(
    cote.elements.map((e) => [
      e.element_id,
      { charge: e.type === 'jalon' ? null : charge(e.element_id), fin: e.fin },
    ]),
  );
}

/** Feuilles d'un côté : activités sans enfant activité. */
function feuilles(cote: Cote): Set<number> {
  const parents = new Set(
    cote.elements
      .filter((e) => e.type === 'activite' && e.parent_id !== null)
      .map((e) => e.parent_id!),
  );
  return new Set(
    cote.elements
      .filter((e) => e.type === 'activite' && !parents.has(e.element_id))
      .map((e) => e.element_id),
  );
}

const jours = (c: number | null): number | null => (c === null ? null : c / 100);

function valeurs(ref: Mesure | null, act: Mesure | null, calendrier: Calendrier): Valeurs {
  const cr = ref?.charge ?? null;
  const ca = act?.charge ?? null;
  const ecart = cr !== null && ca !== null ? ca - cr : null;
  const fr = ref?.fin ?? null;
  const fa = act?.fin ?? null;
  return {
    charge_reference: jours(cr),
    charge_actuelle: jours(ca),
    ecart_charge: jours(ecart),
    ecart_pourcent: ecart !== null && cr !== null ? ecartPourcent(ecart / 100, cr / 100) : null,
    fin_reference: fr,
    fin_actuelle: fa,
    ecart_fin: ref && act ? ecartJoursOuvres(fr, fa, calendrier) : null,
  };
}

/** Comparaison de deux WBS segment par segment. */
function comparerWbs(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] ?? -1) - (y[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

const plusTardive = (dates: (string | null)[]): string | null =>
  dates.reduce<string | null>((m, d) => (d !== null && (m === null || d > m) ? d : m), null);

/** Écart complet (point 4). */
export function calculerEcarts({
  reference,
  actuel,
  calendrier,
}: {
  reference: Cote;
  actuel: Cote;
  calendrier: Calendrier;
}): Ecarts {
  const mesRef = mesures(reference);
  const mesAct = mesures(actuel);
  const feuillesRef = feuilles(reference);
  const feuillesAct = feuilles(actuel);
  const refParId = new Map(reference.elements.map((e) => [e.element_id, e]));
  const actParId = new Map(actuel.elements.map((e) => [e.element_id, e]));
  const projetsAct = new Set(actuel.projets.map((p) => p.projet_id));
  const projetsRef = new Set(reference.projets.map((p) => p.projet_id));
  const ordre = [
    ...actuel.projets,
    ...reference.projets.filter((p) => !projetsAct.has(p.projet_id)),
  ];

  const projets: LigneProjet[] = [];
  for (const p of ordre) {
    // Éléments de ce projet : actuels (projet actuel) puis retirés (présents seulement dans la référence).
    const actuels = actuel.elements.filter((e) => e.projet_id === p.projet_id);
    const retires = reference.elements.filter(
      (e) => e.projet_id === p.projet_id && !actParId.has(e.element_id),
    );
    if (actuels.length + retires.length === 0) continue;
    const lignes = [
      ...actuels.map((e) => ({ e, rang: 0 })),
      ...retires.map((e) => ({ e, rang: 1 })),
    ].sort((a, b) => comparerWbs(a.e.wbs, b.e.wbs) || a.rang - b.rang);
    const elements: LigneElement[] = lignes.map(({ e }) => {
      const r = refParId.has(e.element_id) ? mesRef.get(e.element_id)! : null;
      const a = actParId.has(e.element_id) ? mesAct.get(e.element_id)! : null;
      return {
        element_id: e.element_id,
        type: e.type,
        wbs: e.wbs,
        nom: e.nom,
        etat: r && a ? 'commune' : a ? 'nouvelle' : 'retiree',
        ...valeurs(r, a, calendrier),
      };
    });
    const dansRef = projetsRef.has(p.projet_id);
    const dansAct = projetsAct.has(p.projet_id);
    const cote = (c: Cote, mes: Map<number, Mesure>, fs: Set<number>): Mesure => {
      const siens = c.elements.filter((e) => e.projet_id === p.projet_id);
      return {
        charge: siens
          .filter((e) => fs.has(e.element_id))
          .reduce((s, e) => s + (mes.get(e.element_id)!.charge ?? 0), 0),
        fin: plusTardive(siens.map((e) => e.fin)),
      };
    };
    projets.push({
      projet_id: p.projet_id,
      code: p.code,
      nom: p.nom,
      etat: dansRef && dansAct ? 'commune' : dansAct ? 'nouvelle' : 'retiree',
      ...valeurs(
        dansRef ? cote(reference, mesRef, feuillesRef) : null,
        dansAct ? cote(actuel, mesAct, feuillesAct) : null,
        calendrier,
      ),
      elements,
    });
  }
  return { projets };
}
