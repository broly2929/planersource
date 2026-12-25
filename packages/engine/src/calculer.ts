import { compilerCalendrier, estOuvre } from './calendrier.js';
import type { CalendrierCompile } from './calendrier.js';
import { agregerDates, avancement, sommerCharges } from './agregation.js';
import type { Charges } from './agregation.js';
import { debutPlusTot, dependanceRespectee, finCible, positionBarre } from './dependances.js';
import { drapeauxJalon } from './drapeaux.js';
import { dateJalon } from './jalons.js';
import type { Contrainte } from './dependances.js';
import { cheminWbs, comparerCles } from './tri.js';
import {
  abattementsInvalides,
  capaciteJour,
  capacitesReduites,
  Disponibilites,
} from './disponibilite.js';
import type { FenetreAffectation, RessourceCtx } from './disponibilite.js';
import { joursDepuis, versJour } from './dates.js';
import { aretesDeCycle, construireArbre, idsEnCycle, requis } from './graphe.js';
import type { Arbre } from './graphe.js';
import { parametresDuMode } from './modes/index.js';
import { cleStarr } from './modes/starr.js';
import { drapeauxDuree, fenetreDuree, joursDeFenetre } from './modes/duree.js';
import type { Fenetre } from './modes/duree.js';
import { posesMan, resteMan, saisiesParJour } from './modes/man.js';
import { barreRegul, fenetreRegul, joursRegul } from './modes/regul.js';
import { drapeauxEtal, fenetreEtal, joursEtal } from './modes/etal.js';
import { drapeauxAlap } from './modes/alap.js';
import { plancherStart } from './modes/start.js';
import {
  efficacitesInvalides,
  joursCroissants,
  joursDecroissants,
  remplirEquipe,
} from './modes/equipe.js';
import type { ResultatEquipe } from './modes/equipe.js';
import type { FenetreEtal } from './modes/etal.js';
import { plafondAssignation } from './charge.js';
import { remplirArriere, remplirAvant, remplirFenetreEtReliquat } from './remplissage.js';
import type { Pose } from './remplissage.js';
import type {
  Activite,
  CodeErreur,
  Dependance,
  Assignation,
  Avertissement,
  Entree,
  Mode,
  Projet,
  Ressource,
  Sortie,
  SortieActivite,
  SortieDependance,
  SortieJalon,
  SortieProjet,
  TravailPose,
} from './types.js';

const DNR = 'dependance_non_respectee';
/** Charge d'une saisie manuelle : une demi-journée (SPEC 3). */
const DEMI_JOURNEE = 50;

export class ErreurMoteur extends Error {
  readonly code: CodeErreur;
  /** identifiants fautifs, triés croissants */
  readonly ids: number[];

  constructor(code: CodeErreur, ids: number[], message?: string) {
    super(message ?? code);
    this.name = 'ErreurMoteur';
    this.code = code;
    this.ids = ids;
  }
}

/** Éléments d'entrée incohérents : ids triés, sans doublon (dépendance : id inconnu ; assignation, saisie : id d'assignation ; calendrier : son id). */
function idsInvalides(entree: Entree): number[] {
  const ids = new Set(entree.elements.map((e) => e.id));
  const elements = new Map(entree.elements.map((e) => [e.id, e]));
  const activites = new Set(entree.elements.filter((e) => e.type === 'activite').map((e) => e.id));
  const fautifs = new Set<number>();
  // prédécesseurs externes (SPEC §5.1, D-303) : id unique et hors de l'entrée, deux dates ou aucune, fin ≥ début
  const externes = new Set<number>();
  for (const x of entree.predecesseursExternes ?? []) {
    const dates = (x.debut === undefined) === (x.fin === undefined);
    const ordre = x.debut === undefined || x.fin === undefined || x.fin >= x.debut;
    if (ids.has(x.id) || externes.has(x.id) || !dates || !ordre) fautifs.add(x.id);
    externes.add(x.id);
  }
  for (const d of entree.dependances) {
    if (!ids.has(d.predecesseurId) && !externes.has(d.predecesseurId)) {
      fautifs.add(d.predecesseurId);
    }
    if (!ids.has(d.successeurId)) fautifs.add(d.successeurId);
  }
  for (const e of entree.elements) {
    if (e.type === 'jalon' && e.nature === 'fixe' && e.dateValidee === undefined) fautifs.add(e.id);
  }
  const parents = new Set(entree.elements.map((e) => e.parentId));
  for (const e of entree.elements) {
    // feuilles ouvertes seulement : un parent ignore son mode, une activité close n'est pas replanifiée
    const feuille = e.type === 'activite' && !e.close && !parents.has(e.id);
    if (feuille && (e.mode === 'START' || e.mode === 'STARR') && e.debutValide === undefined) {
      fautifs.add(e.id);
    }
    if (feuille && (e.mode === 'FDUR' || e.mode === 'DDUR') && e.dureeValidee !== undefined) {
      if (!Number.isInteger(e.dureeValidee) || e.dureeValidee < 1) fautifs.add(e.id);
    }
    if (feuille && e.mode === 'REGUL') {
      const { debutValide: d, finValide: f } = e;
      if (d === undefined || f === undefined || joursDepuis(f) < joursDepuis(d)) fautifs.add(e.id);
    }
    // ETAL (SPEC §5.1, D-296) : deux bornes, éléments de l'entrée
    if (feuille && e.mode === 'ETAL') {
      const { borneApres: a, borneAvant: b } = e;
      if (a === undefined || b === undefined || !ids.has(a) || !ids.has(b)) fautifs.add(e.id);
    }
    // EQUIPE (SPEC §5.6 « EQUIPE », D-445) : charge commune restante entière ≥ 0
    if (feuille && e.mode === 'EQUIPE') {
      const r = e.resteCommun;
      if (r === undefined || !Number.isInteger(r) || r < 0) fautifs.add(e.id);
    }
    // enveloppe (D-516) : charge commune restante facultative, entière ≥ 0
    if (e.type === 'activite' && !e.close && parents.has(e.id) && e.mode === 'EQUIPE') {
      const r = e.resteCommun;
      if (r !== undefined && (!Number.isInteger(r) || r < 0)) fautifs.add(e.id);
    }
  }
  // périodes d'efficacité (D-445) : valeur de 1 à 1000, fin ≥ début, sans chevauchement
  for (const r of entree.ressources) {
    if (r.efficacites && efficacitesInvalides(r.efficacites)) fautifs.add(r.id);
    // congés prévisionnels (D-455, point 7)
    if (r.abattements && abattementsInvalides(r.abattements)) fautifs.add(r.id);
  }
  // ERR-10 (SPEC 5.6, D-056) : une saisie porte sur une assignation d'une feuille MAN (close permise),
  // vaut 0,5 j et est unique par (assignation, jour, demi-journée)
  const assignations = new Map(entree.assignations.map((a) => [a.id, a]));
  const vues = new Set<string>();
  for (const s of entree.saisies) {
    const a = assignations.get(s.assignationId);
    const e = a === undefined ? undefined : elements.get(a.activiteId);
    const cle = `${s.assignationId}:${s.jour}:${s.demiJournee}`;
    const surMan = e?.type === 'activite' && e.mode === 'MAN' && !parents.has(e.id);
    if (!surMan || s.charge !== DEMI_JOURNEE || vues.has(cle)) fautifs.add(s.assignationId);
    vues.add(cle);
  }
  for (const a of entree.assignations) if (!activites.has(a.activiteId)) fautifs.add(a.id);
  for (const c of entree.calendriers) if (c.joursTravailles.length === 0) fautifs.add(c.id);
  return [...fautifs].sort((a, b) => a - b);
}

/**
 * Contexte d'une ressource (D-276) : sans absence, son calendrier tel quel ; sinon un calendrier propre où
 * chaque jour d'absence en journée entière (ou matin et après-midi le même jour) est férié, et l'ensemble
 * des jours en demi-journée. Un forfait de congés (D-455) y ajoute la capacité des jours réduits.
 */
function contexteRessource(r: Ressource, cal: CalendrierCompile): RessourceCtx {
  const ctx = contexteAbsences(r, cal);
  if (!r.abattements || r.abattements.length === 0) return ctx;
  return { ...ctx, reduits: capacitesReduites(ctx, r.abattements) };
}

function contexteAbsences(r: Ressource, cal: CalendrierCompile): RessourceCtx {
  if (!r.absences || r.absences.length === 0) return { capacite: r.capacite, cal };
  const portions = new Map<number, Set<string>>();
  for (const a of r.absences) {
    const jour = joursDepuis(a.jour);
    const p = portions.get(jour) ?? new Set<string>();
    p.add(a.portion);
    portions.set(jour, p);
  }
  const feries = new Set(cal.feries);
  const demi = new Set<number>();
  for (const [jour, p] of portions) {
    if (p.has('journee') || (p.has('matin') && p.has('apres_midi'))) feries.add(jour);
    else demi.add(jour);
  }
  return { capacite: r.capacite, cal: { jours: cal.jours, feries }, demi };
}

/** Modes à dates imposées : planifiés en passe A, jamais déplacés par leurs dépendances (SPEC 5.2, 5.3). */
function aDatesImposees(mode: Mode): boolean {
  return mode === 'REGUL' || mode === 'MAN';
}

/** Réel regroupé une fois par assignation (D-294 (1)), sans balayage par assignation. */
type ReelParAssignation = ReadonlyMap<number, readonly { jour: number; charge: number }[]>;

function regrouperReel(entree: Entree): ReelParAssignation {
  const reel = new Map<number, { jour: number; charge: number }[]>();
  for (const t of entree.travailReel) {
    const liste = reel.get(t.assignationId) ?? [];
    liste.push({ jour: joursDepuis(t.jour), charge: t.charge });
    reel.set(t.assignationId, liste);
  }
  return reel;
}

/**
 * Charge depuis le taux d'une assignation sur les jours de `debutCompte` à `fin` (D-276, D-292, D-294) :
 * part taux = ⌊taux × capacité × demi-jours ouvrés de la ressource⌋ ; reste = max(0, part − réel de ces
 * jours) ; charge = réel total + reste. Un jour réduit par un forfait de congés compte son plafond d'assignation (D-455).
 * Jours vides (`fin` < `debutCompte`) : part 0.
 */
function chargeTaux(
  a: Assignation,
  r: RessourceCtx,
  debutCompte: number,
  fin: number,
  reel: ReelParAssignation,
  aff: BornesAffectation | null,
): Assignation {
  // D-449 : seuls les jours couverts par l'affectation au projet comptent ; sans affectation, aucun
  const debut = aff === null ? fin + 1 : Math.max(debutCompte, aff.debut ?? debutCompte);
  const dernier = aff === null ? fin : Math.min(fin, aff.fin ?? fin);
  let demiJours = 0;
  let partReduite = 0;
  for (let j = debut; j <= dernier; j += 1) {
    if (!estOuvre(r.cal, j)) continue;
    if (r.reduits?.has(j)) partReduite += plafondAssignation(capaciteJour(r, j), a.taux);
    else demiJours += r.demi?.has(j) ? 1 : 2;
  }
  const part = Math.floor((a.taux * r.capacite * demiJours) / 20000) + partReduite;
  const reelCompte = (reel.get(a.id) ?? [])
    .filter((t) => t.jour >= debut && t.jour <= dernier)
    .reduce((somme, t) => somme + t.charge, 0);
  const reste = Math.max(0, part - reelCompte);
  return { ...a, charge: a.chargeReelle + reste, resteAFaire: reste };
}

/** Bornes de l'affectation d'une ressource à un projet, en jours ; null : pas de borne. */
interface BornesAffectation {
  debut: number | null;
  fin: number | null;
}

/** Affectation de la ressource au projet (D-449, même source que le moteur au §5.4) ; null sans affectation. */
function bornesAffectation(
  projet: Projet | undefined,
  ressourceId: number,
): BornesAffectation | null {
  const f = projet?.affectations.find((x) => x.ressourceId === ressourceId);
  if (!f) return null;
  return {
    debut: f.debut === undefined ? null : joursDepuis(f.debut),
    fin: f.fin === undefined ? null : joursDepuis(f.fin),
  };
}

/**
 * REGUL (D-449), ETAL (D-459) et FDUR (D-492), SPEC §5.6 : la cible se répartit sur les seuls jours de la fenêtre couverts par l'affectation ;
 * sans affectation, la fenêtre entière (rien n'y est posable).
 */
function joursAffectes(jours: number[], aff: BornesAffectation | null): number[] {
  if (aff === null) return jours;
  return jours.filter(
    (j) => (aff.debut === null || j >= aff.debut) && (aff.fin === null || j <= aff.fin),
  );
}

/**
 * Charge depuis le taux (D-276, SPEC §4 point 12) : pour une assignation au champ vrai d'une feuille REGUL
 * ouverte, charge = réel + taux × capacité × jours ouvrés restants (du maximum de D0 et du début de fenêtre à
 * la fin validée ; demi-journée d'absence : 0,5), au centième inférieur ; reste = max(0, part taux − réel des
 * jours comptés dans la part taux, D-294) ; charge = réel total + reste (D-292).
 * Renvoie les identifiants des assignations recalculées et la liste d'assignations à planifier.
 */
function chargesDepuisTaux(
  entree: Entree,
  d0: number,
  ressources: ReadonlyMap<number, RessourceCtx>,
  tempsRestant: ReadonlySet<number>,
): { calculees: Set<number>; assignations: Assignation[] } {
  const calculees = new Set<number>();
  if (!entree.assignations.some((a) => a.chargeDepuisTaux)) {
    return { calculees, assignations: entree.assignations };
  }
  const elements = new Map(entree.elements.map((e) => [e.id, e]));
  const parents = new Set(entree.elements.map((e) => e.parentId));
  const projets = new Map(entree.projets.map((p) => [p.id, p]));
  const reelParAssignation = regrouperReel(entree);
  const assignations = entree.assignations.map((a) => {
    const e = elements.get(a.activiteId);
    if (!a.chargeDepuisTaux || e?.type !== 'activite' || e.mode !== 'REGUL') return a;
    // temps restant (D-423) : planifié en passe C, sans charge depuis le taux
    if (tempsRestant.has(a.id)) return a;
    if (e.close || parents.has(e.id)) return a;
    const projet = projets.get(e.projetId);
    const r = ressources.get(a.ressourceId);
    if (!projet || !r) return a;
    const f = fenetreRegul(e, Math.max(d0, joursDepuis(projet.debut)));
    calculees.add(a.id);
    // D-292, D-294 (1) : la part taux couvre de debutCompte à la fin de fenêtre ; seul le réel de ces jours en est déduit
    return chargeTaux(
      a,
      r,
      Math.max(d0, f.debut),
      f.fin,
      reelParAssignation,
      bornesAffectation(projet, a.ressourceId),
    );
  });
  return { calculees, assignations };
}

/**
 * Enveloppes (SPEC §5.6 « Enveloppe : charge globale et détail », D-516) : activités parentes EQUIPE qui portent
 * une charge commune restante ou des assignations ; une seule par branche, la plus haute.
 */
function trouverEnveloppes(entree: Entree, arbre: Arbre): Set<number> {
  const assignees = new Set(entree.assignations.map((a) => a.activiteId));
  const candidates = new Set(
    entree.elements
      .filter(
        (e) =>
          e.type === 'activite' &&
          e.mode === 'EQUIPE' &&
          arbre.enfants.has(e.id) &&
          (e.resteCommun !== undefined || assignees.has(e.id)),
      )
      .map((e) => e.id),
  );
  return new Set(
    [...candidates].filter((id) => !arbre.ancetres(id).some((x) => candidates.has(x))),
  );
}

export function calculer(brute: Entree): Sortie {
  const invalides = idsInvalides(brute);
  if (invalides.length > 0) throw new ErreurMoteur('entree_invalide', invalides);
  const d0 = joursDepuis(brute.d0);
  const horizon = joursDepuis(brute.horizon);
  const cals = new Map(brute.calendriers.map((c) => [c.id, compilerCalendrier(c)]));
  const calDefaut = requis(cals, brute.calendrierDefautId);
  const ressources = new Map<number, RessourceCtx>(
    brute.ressources.map((r) => [r.id, contexteRessource(r, requis(cals, r.calendrierId))]),
  );
  // temps restant (D-423, SPEC §5.2 point 3) : assignations d'une feuille REGUL ouverte, planifiées en passe C
  const parentsBruts = new Set(brute.elements.map((e) => e.parentId));
  const elementsBruts = new Map(brute.elements.map((e) => [e.id, e]));
  const tempsRestant = new Set(
    brute.assignations
      .filter((a) => {
        const e = elementsBruts.get(a.activiteId);
        return (
          a.tempsRestant === true &&
          e?.type === 'activite' &&
          e.mode === 'REGUL' &&
          !e.close &&
          !parentsBruts.has(e.id)
        );
      })
      .map((a) => a.id),
  );
  // charge depuis le taux, calculée en entrée de passe A (D-276)
  const recalcul = chargesDepuisTaux(brute, d0, ressources, tempsRestant);
  const entree: Entree = { ...brute, assignations: recalcul.assignations };
  // assignations après le calcul : une feuille ETAL ouverte recalcule sa charge depuis le taux en passe B (D-296)
  const courantes = new Map(entree.assignations.map((a) => [a.id, a]));
  const reelParAssignation = regrouperReel(entree);
  const fenetres = new Map<string, FenetreAffectation>();
  for (const p of entree.projets) {
    for (const a of p.affectations) {
      fenetres.set(`${p.id}:${a.ressourceId}`, {
        debut: a.debut === undefined ? null : joursDepuis(a.debut),
        fin: a.fin === undefined ? null : joursDepuis(a.fin),
        taux: a.taux,
      });
    }
  }
  const dispo = new Disponibilites(
    ressources,
    fenetres,
    new Map(entree.projets.map((p) => [p.id, p.parentId])),
  );
  const projets = new Map(entree.projets.map((p) => [p.id, p]));
  const assignationRessource = new Map(entree.assignations.map((a) => [a.id, a.ressourceId]));
  const elements = new Map(entree.elements.map((e) => [e.id, e]));
  const reelParActivite = new Map<number, { min: number; max: number }>();
  const assignationActivite = new Map(entree.assignations.map((a) => [a.id, a.activiteId]));
  for (const t of entree.travailReel) {
    const jour = joursDepuis(t.jour);
    const act = requis(assignationActivite, t.assignationId);
    dispo.consommer(
      requis(assignationRessource, t.assignationId),
      jour,
      t.charge,
      requis(elements, act).projetId,
    );
    const b = reelParActivite.get(act);
    reelParActivite.set(
      act,
      b ? { min: Math.min(b.min, jour), max: Math.max(b.max, jour) } : { min: jour, max: jour },
    );
  }
  for (const t of entree.travailExterne) {
    dispo.consommer(t.ressourceId, joursDepuis(t.jour), t.charge);
  }

  const arbre = construireArbre(entree.elements);
  // enveloppes (SPEC §5.6 « Enveloppe », D-516) : elles portent du travail en plus de leur détail
  const enveloppes = trouverEnveloppes(entree, arbre);
  const porteurs = [...arbre.feuilles, ...enveloppes];
  /** Éléments qui portent des dates et des charges sous `id` : feuilles, et enveloppes (`id` compris). */
  const porteursDe = (id: number): number[] => {
    const feuilles = arbre.feuillesDe(id);
    if (enveloppes.size === 0 || !arbre.enfants.has(id)) return feuilles;
    return [...feuilles, ...[id, ...arbre.descendants(id)].filter((x) => enveloppes.has(x))];
  };
  // prédécesseurs externes (SPEC §5.3, D-303) : dates fixes, lus comme déjà traités ; sans dates, leurs
  // dépendances sont ignorées (aucune contrainte, aucun contrôle, drapeaux vides)
  const externes = new Set((entree.predecesseursExternes ?? []).map((x) => x.id));
  // arcs des bornes d'une feuille ETAL ouverte (SPEC 5.2, D-296) : « Après » → X et « Avant » → X
  const etalees = new Set<number>();
  const arcsBornes: Dependance[] = [];
  for (const e of entree.elements) {
    if (e.type !== 'activite' || e.mode !== 'ETAL' || e.close || arbre.enfants.has(e.id)) continue;
    etalees.add(e.id);
    for (const b of [e.borneApres, e.borneAvant]) {
      if (b !== undefined)
        arcsBornes.push({ predecesseurId: b, successeurId: e.id, type: 'FD', delai: 0 });
    }
  }
  const cycle = idsEnCycle(
    entree.elements.map((e) => e.id),
    aretesDeCycle(entree.elements, [...entree.dependances, ...arcsBornes], arbre),
  );
  if (cycle.length > 0) throw new ErreurMoteur('cycle_dependances', cycle);

  const dependancesParSuccesseur = new Map<number, Dependance[]>();
  for (const d of entree.dependances) {
    dependancesParSuccesseur.set(d.successeurId, [
      ...(dependancesParSuccesseur.get(d.successeurId) ?? []),
      d,
    ]);
  }
  const dates = new Map<number, { debut: number; fin: number }>();
  for (const x of entree.predecesseursExternes ?? []) {
    if (x.debut !== undefined && x.fin !== undefined) {
      dates.set(x.id, { debut: joursDepuis(x.debut), fin: joursDepuis(x.fin) });
    }
  }
  const datesNoeud = (id: number): { debut: number; fin: number } | null => {
    return agregerDates(porteursDe(id).flatMap((f) => dates.get(f) ?? []));
  };
  const contraintesDe = (id: number): Contrainte[] =>
    [id, ...arbre.ancetres(id)]
      .flatMap((x) => dependancesParSuccesseur.get(x) ?? [])
      .flatMap((d) => {
        const p = datesNoeud(d.predecesseurId);
        return p ? [{ type: d.type, delai: d.delai, debutP: p.debut, finP: p.fin }] : [];
      });

  // passe A (SPEC 5.2) : feuilles MAN et REGUL ouvertes (dates imposées), hors de l'ordre de la
  // passe B ; la détection des cycles, faite plus haut sur le graphe complet, les a gardées
  const passeA = new Set(
    arbre.feuilles.filter((f) => {
      const e = requis(elements, f);
      return e.type === 'activite' && !e.close && aDatesImposees(e.mode);
    }),
  );
  const saisies = saisiesParJour(entree.saisies);
  /** Reste à faire de sortie d'une assignation (D-057). */
  const resteDe = (a: Assignation): number => {
    const e = requis(elements, a.activiteId);
    if (e.type !== 'activite') return a.resteAFaire;
    if (e.close) return 0;
    if (e.mode === 'MAN' && !arbre.enfants.has(e.id)) return resteMan(saisies.get(a.id), d0);
    return a.resteAFaire;
  };
  // ordre de traitement des feuilles de la passe B : Kahn, départage par comparerCles
  const arcs = new Map<number, Set<number>>();
  const entrants = new Map<number, number>(
    porteurs.filter((f) => !passeA.has(f)).map((f) => [f, 0]),
  );
  const ajouterArc = (src: number, tgt: number): void => {
    const set = arcs.get(src) ?? new Set<number>();
    if (set.has(tgt)) return;
    set.add(tgt);
    arcs.set(src, set);
    entrants.set(tgt, requis(entrants, tgt) + 1);
  };
  // une enveloppe est prête quand tout son détail est traité (D-516)
  for (const x of enveloppes) {
    for (const f of arbre.feuillesDe(x)) if (!passeA.has(f)) ajouterArc(f, x);
  }
  for (const d of [...entree.dependances, ...arcsBornes]) {
    // un prédécesseur externe n'entre pas dans le tri de la passe B (SPEC §5.3, D-303)
    if (externes.has(d.predecesseurId)) continue;
    for (const src of porteursDe(d.predecesseurId)) {
      if (passeA.has(src)) continue;
      for (const tgt of porteursDe(d.successeurId)) {
        if (!passeA.has(tgt)) ajouterArc(src, tgt);
      }
    }
  }
  const cle = (id: number) => {
    const e = requis(elements, id);
    return {
      ...cleStarr(e),
      prioriteActivite: e.type === 'activite' ? e.priorite : 0,
      ordreProjet: requis(projets, e.projetId).ordre ?? [],
      chemin: cheminWbs(id, elements),
      projetId: e.projetId,
      id,
    };
  };
  const prets = [...entrants.keys()].filter((f) => requis(entrants, f) === 0);
  const ordre: number[] = [];
  while (prets.length > 0) {
    // un jalon prêt passe avant toute activité prête
    const estJalon = (id: number): boolean => requis(elements, id).type === 'jalon';
    let meilleur = 0;
    for (let i = 1; i < prets.length; i += 1) {
      const a = prets[i] as number;
      const b = prets[meilleur] as number;
      if (estJalon(a) !== estJalon(b) ? estJalon(a) : comparerCles(cle(a), cle(b)) < 0)
        meilleur = i;
    }
    const [id] = prets.splice(meilleur, 1) as [number];
    ordre.push(id);
    for (const t of arcs.get(id) ?? []) {
      const n = requis(entrants, t) - 1;
      entrants.set(t, n);
      if (n === 0) prets.push(t);
    }
  }

  const travail: TravailPose[] = [];
  const avertissements: Avertissement[] = [];
  const sortieActivites: SortieActivite[] = [];
  const sortieJalons: SortieJalon[] = [];
  const chargesFeuilles = new Map<number, Charges>();
  /** Premier et dernier jour portant du travail d'une activité planifiée (hors barre), pour la passe C. */
  const bornesTravail = new Map<number, { debut: number; fin: number }>();

  /**
   * Feuille MAN ouverte (SPEC 5.6, D-056) : recopie des saisies à partir de D0, une ligne par assignation
   * et par jour ; dates = première et dernière saisie, toutes dates confondues ; sans saisie, aucune date ;
   * drapeau `surcharge` seul, jamais de `retard`.
   */
  const planifierMan = (
    id: number,
    projetId: number,
    mesAssignations: readonly Assignation[],
    charges: Charges,
  ): void => {
    let surchargee = false;
    const bornes: number[] = [];
    for (const a of mesAssignations) {
      const jours = saisies.get(a.id);
      bornes.push(...(jours?.keys() ?? []));
      for (const p of posesMan(dispo, a.ressourceId, projetId, jours, d0)) {
        dispo.consommer(a.ressourceId, p.jour, p.charge, projetId);
        travail.push({
          assignationId: a.id,
          jour: versJour(p.jour),
          charge: p.charge,
          surcharge: p.surcharge,
        });
        if (p.surcharge > 0) surchargee = true;
      }
    }
    const d = bornes.length === 0 ? null : { debut: Math.min(...bornes), fin: Math.max(...bornes) };
    if (d) dates.set(id, d);
    sortieActivites.push({
      id,
      debut: d ? versJour(d.debut) : null,
      fin: d ? versJour(d.fin) : null,
      ...charges,
      drapeaux: surchargee ? ['surcharge'] : [],
    });
  };

  /** Réel des assignations au temps restant, par activité. */
  const reelTempsRestant = new Map<number, number>();
  for (const a of entree.assignations) {
    if (!tempsRestant.has(a.id)) continue;
    reelTempsRestant.set(a.activiteId, (reelTempsRestant.get(a.activiteId) ?? 0) + a.chargeReelle);
  }

  /** Charge du détail d'une enveloppe (D-516) : réel + reste de ses feuilles ; temps restant : réel seul. */
  const chargeDetail = (id: number): number => {
    const feuilles = new Set(arbre.feuillesDe(id));
    const { reel, reste } = sommerCharges(
      [...feuilles].flatMap((f) => chargesFeuilles.get(f) ?? []),
    );
    return [...feuilles].reduce((s, f) => s + (reelTempsRestant.get(f) ?? 0), reel + reste);
  };

  const efficacites = new Map(entree.ressources.map((r) => [r.id, r.efficacites ?? []]));
  /**
   * Feuille ouverte EQUIPE (SPEC §5.6 « EQUIPE », D-445) : charge commune vidée en parallèle par ses assignations,
   * au plus tôt depuis le début au plus tôt (début validé facultatif, comme START), ou à rebours depuis la fin
   * cible FF avec repli au plus tôt. Reste d'une assignation = occupation posée, charge = réel + reste.
   * Enveloppe (D-516) : même remplissage pour sa part non détaillée ; ni barre ni sortie propres, agrégées à la fin.
   */
  const planifierEquipe = (
    act: Activite,
    plancher: number,
    contraintes: readonly Contrainte[],
    mesAssignations: readonly Assignation[],
  ): void => {
    const debutTot = debutPlusTot(calDefaut, plancherStart(plancher, act), contraintes);
    const cible = finCible(calDefaut, contraintes);
    const membres = mesAssignations.map((a) => ({
      id: a.id,
      ressourceId: a.ressourceId,
      taux: a.taux,
      efficacites: efficacites.get(a.ressourceId) ?? [],
    }));
    const enveloppe = enveloppes.has(act.id);
    const commun = Math.max(0, (act.resteCommun ?? 0) - (enveloppe ? chargeDetail(act.id) : 0));
    let r: ResultatEquipe | null = null;
    if (cible !== null) {
      const arriere = remplirEquipe(
        dispo,
        act.projetId,
        membres,
        commun,
        joursDecroissants(cible, debutTot),
      );
      if (arriere.pot === 0) r = arriere;
    }
    r ??= remplirEquipe(dispo, act.projetId, membres, commun, joursCroissants(debutTot, horizon));
    let premier: number | null = null;
    let dernier: number | null = null;
    const borne = (j: number): void => {
      premier = premier === null ? j : Math.min(premier, j);
      dernier = dernier === null ? j : Math.max(dernier, j);
    };
    const reel = reelParActivite.get(act.id);
    if (reel) {
      borne(reel.min);
      borne(reel.max);
    }
    const apres = mesAssignations.map((a) => {
      let pose = 0;
      for (const p of r.poses.get(a.id) ?? []) {
        dispo.consommer(a.ressourceId, p.jour, p.charge, act.projetId);
        travail.push({
          assignationId: a.id,
          jour: versJour(p.jour),
          charge: p.charge,
          surcharge: 0,
        });
        pose += p.charge;
        borne(p.jour);
      }
      const nouvelle = { ...a, resteAFaire: pose, charge: a.chargeReelle + pose };
      courantes.set(a.id, nouvelle);
      recalcul.calculees.add(a.id);
      return nouvelle;
    });
    const charges: Charges = {
      charge: apres.reduce((s, a) => s + a.charge, 0),
      reel: apres.reduce((s, a) => s + a.chargeReelle, 0),
      reste: apres.reduce((s, a) => s + a.resteAFaire, 0),
    };
    chargesFeuilles.set(act.id, charges);
    if (r.pot > 0) {
      avertissements.push({
        code: 'reste_non_pose',
        activiteId: act.id,
        reste: Math.ceil(r.pot / 100),
      });
    }
    if (enveloppe) {
      if (premier !== null && dernier !== null) dates.set(act.id, { debut: premier, fin: dernier });
      return;
    }
    if (premier === null || dernier === null) {
      const barre = positionBarre(calDefaut, debutTot, act.dureeValidee ?? 1, cible);
      premier = barre.debut;
      dernier = barre.fin;
    }
    dates.set(act.id, { debut: premier, fin: dernier });
    sortieActivites.push({
      id: act.id,
      debut: versJour(premier),
      fin: versJour(dernier),
      ...charges,
      drapeaux: drapeauxAlap(dernier, act),
    });
  };

  /** Planifie une feuille (jalon ou activité) : travail posé, dates, drapeaux ; appelable par les passes A et B. */
  const planifier = (id: number): void => {
    const act = requis(elements, id);
    const projet = requis(projets, act.projetId);
    const plancher = Math.max(d0, joursDepuis(projet.debut));
    // un REGUL, un MAN ou un ETAL n'est pas déplacé par ses dépendances (SPEC 5.3) : contrôle après la passe B
    const imposee = act.type === 'activite' && (aDatesImposees(act.mode) || etalees.has(id));
    const contraintes = imposee ? [] : contraintesDe(id);
    if (act.type === 'jalon') {
      const j = dateJalon(calDefaut, act, plancher, contraintes);
      dates.set(id, { debut: j.date, fin: j.date });
      sortieJalons.push({ id, date: versJour(j.date), drapeaux: drapeauxJalon(j.retard) });
      return;
    }
    // une ressource n'est assignée qu'une fois à une activité : unicité (activité, ressource) garantie
    // par la base (migration 006) ; le moteur s'y appuie (un jeu de poses par ressource et par activité)
    // temps restant (D-423) : hors des passes A et B, planifié en passe C
    let mesAssignations = entree.assignations
      .filter((a) => a.activiteId === act.id && !tempsRestant.has(a.id))
      .sort((a, b) => a.id - b.id);
    // ETAL (SPEC §5.6, D-296) : fenêtre connue au traitement, charge depuis le taux calculée sur elle
    let etal: FenetreEtal | null = null;
    if (etalees.has(id)) {
      const borne = (b: number | undefined) => (b === undefined ? null : datesNoeud(b));
      const f = fenetreEtal(calDefaut, borne(act.borneApres), borne(act.borneAvant), plancher);
      etal = f;
      mesAssignations = mesAssignations.map((a) => {
        const r = ressources.get(a.ressourceId);
        if (!a.chargeDepuisTaux || !r) return a;
        // fenêtre vide : part taux 0, reste 0, charge = réel total
        const c = chargeTaux(
          a,
          r,
          f.vide ? f.fin + 1 : Math.max(d0, f.debut),
          f.fin,
          reelParAssignation,
          bornesAffectation(projets.get(act.projetId), a.ressourceId),
        );
        recalcul.calculees.add(a.id);
        courantes.set(a.id, c);
        return c;
      });
    }
    const charges: Charges = {
      charge: mesAssignations.reduce((s, a) => s + a.charge, 0),
      reel: mesAssignations.reduce((s, a) => s + a.chargeReelle, 0),
      reste: mesAssignations.reduce((s, a) => s + resteDe(a), 0),
    };
    chargesFeuilles.set(id, charges);
    if (act.close) {
      // activité close : rien n'est posé, les dates sont les bornes du travail réel
      const r = reelParActivite.get(id);
      if (r) dates.set(id, { debut: r.min, fin: r.max });
      if (enveloppes.has(id)) return;
      sortieActivites.push({
        id,
        debut: r ? versJour(r.min) : null,
        fin: r ? versJour(r.max) : null,
        ...charges,
        drapeaux: [],
      });
      return;
    }
    if (act.mode === 'MAN') {
      planifierMan(act.id, act.projetId, mesAssignations, charges);
      return;
    }
    if (act.mode === 'EQUIPE') {
      planifierEquipe(act, plancher, contraintes, mesAssignations);
      return;
    }
    const mode = parametresDuMode(act, plancher, finCible(calDefaut, contraintes));
    const debutTot = debutPlusTot(calDefaut, mode.plancher, contraintes);
    const cible = mode.cible;
    let premier: number | null = null;
    let dernier: number | null = null;
    const borne = (j: number): void => {
      premier = premier === null ? j : Math.min(premier, j);
      dernier = dernier === null ? j : Math.max(dernier, j);
    };
    const reel = reelParActivite.get(act.id);
    if (reel) {
      borne(reel.min);
      borne(reel.max);
    }
    const aPoser = mesAssignations.filter((a) => a.resteAFaire > 0);
    let surchargee = false;
    let resultats: { a: Assignation; poses: Pose[]; reste: number }[] | null = null;
    let fenetre: Fenetre | null = null;
    const duree = mode.duree;
    const regul = mode.regul;
    if (etal) {
      const f = etal;
      const jours = joursEtal(f);
      resultats = aPoser.map((a) => ({
        a,
        ...(f.vide
          ? remplirAvant(
              dispo,
              a.ressourceId,
              act.projetId,
              a.taux,
              a.resteAFaire,
              f.depart,
              horizon,
            )
          : remplirFenetreEtReliquat(
              dispo,
              a.ressourceId,
              act.projetId,
              a.taux,
              a.resteAFaire,
              joursAffectes(jours, bornesAffectation(projets.get(act.projetId), a.ressourceId)),
              false,
              f.fin + 1,
              horizon,
            )),
      }));
    } else if (regul) {
      const jours = joursRegul(regul);
      resultats = aPoser.map((a) => ({
        a,
        ...remplirFenetreEtReliquat(
          dispo,
          a.ressourceId,
          act.projetId,
          a.taux,
          a.resteAFaire,
          joursAffectes(jours, bornesAffectation(projets.get(act.projetId), a.ressourceId)),
          false,
          Math.max(regul.fin + 1, regul.debut),
          horizon,
        ),
      }));
    } else if (duree) {
      const f = fenetreDuree(calDefaut, debutTot, duree.n, cible, reel?.min ?? null);
      fenetre = f;
      const jours = joursDeFenetre(calDefaut, Math.max(f.debut, d0, debutTot), f.fin);
      resultats = aPoser.map((a) => ({
        a,
        ...remplirFenetreEtReliquat(
          dispo,
          a.ressourceId,
          act.projetId,
          a.taux,
          a.resteAFaire,
          // DDUR ignore les dates d'affectation (SPEC §5.6)
          duree.ignorerCapacite
            ? jours
            : joursAffectes(jours, bornesAffectation(projets.get(act.projetId), a.ressourceId)),
          duree.ignorerCapacite,
          Math.max(f.fin + 1, debutTot),
          horizon,
        ),
      }));
    } else if (cible !== null) {
      const arriere = aPoser.map((a) =>
        remplirArriere(dispo, a.ressourceId, act.projetId, a.taux, a.resteAFaire, debutTot, cible),
      );
      if (arriere.every((p) => p !== null)) {
        resultats = aPoser.map((a, k) => ({ a, poses: arriere[k] as Pose[], reste: 0 }));
      }
    }
    resultats ??= aPoser.map((a) => ({
      a,
      ...remplirAvant(dispo, a.ressourceId, act.projetId, a.taux, a.resteAFaire, debutTot, horizon),
    }));
    for (const { a, poses, reste } of resultats) {
      for (const p of poses) {
        dispo.consommer(a.ressourceId, p.jour, p.charge, act.projetId);
        travail.push({
          assignationId: a.id,
          jour: versJour(p.jour),
          charge: p.charge,
          surcharge: p.surcharge,
        });
        if (p.surcharge > 0) surchargee = true;
        borne(p.jour);
      }
      if (reste > 0) avertissements.push({ code: 'reste_non_pose', assignationId: a.id, reste });
    }
    if (premier !== null && dernier !== null)
      bornesTravail.set(id, { debut: premier, fin: dernier });
    if (premier === null || dernier === null) {
      const barre = etal
        ? etal.vide
          ? { debut: etal.depart, fin: etal.depart }
          : barreRegul(calDefaut, etal)
        : regul
          ? barreRegul(calDefaut, regul)
          : positionBarre(calDefaut, debutTot, act.dureeValidee ?? 1, cible);
      premier = barre.debut;
      dernier = barre.fin;
    }
    dates.set(id, { debut: premier, fin: dernier });
    const drapeaux = etal
      ? drapeauxEtal(dernier, etal)
      : fenetre
        ? drapeauxDuree(dernier, fenetre, surchargee)
        : mode.drapeaux(premier, dernier);
    sortieActivites.push({
      id: act.id,
      debut: versJour(premier),
      fin: versJour(dernier),
      ...charges,
      drapeaux,
    });
  };

  /**
   * Passe C, temps restant (D-423, SPEC §5.2 point 3) : après les passes A et B, par identifiant d'assignation, chaque
   * jour ouvré de la ressource du maximum de D0 et du début de fenêtre REGUL à la fin validée (et l'horizon) :
   * planifié = min(max(0, plafond d'assignation du jour − réel de l'assignation ce jour-là), charge posable). Reste =
   * somme planifiée, charge = réel total + reste. Ne déplace aucun autre placement.
   */
  const passeC = (): void => {
    const ids = [...tempsRestant].sort((a, b) => a - b);
    const activitesTouchees = new Set<number>();
    for (const aid of ids) {
      const a = requis(courantes, aid);
      const act = requis(elements, a.activiteId);
      if (act.type !== 'activite') continue;
      const projet = requis(projets, act.projetId);
      const f = fenetreRegul(act, Math.max(d0, joursDepuis(projet.debut)));
      const reelJour = new Map<number, number>();
      for (const t of reelParAssignation.get(a.id) ?? []) {
        reelJour.set(t.jour, (reelJour.get(t.jour) ?? 0) + t.charge);
      }
      let total = 0;
      let premier: number | null = null;
      let dernier: number | null = null;
      for (let j = Math.max(d0, f.debut); j <= Math.min(f.fin, horizon); j += 1) {
        if (!dispo.estOuvre(a.ressourceId, j)) continue;
        const plafond = plafondAssignation(dispo.capaciteDuJour(a.ressourceId, j), a.taux);
        const cible = Math.max(0, plafond - (reelJour.get(j) ?? 0));
        const charge = Math.min(cible, dispo.posable(a.ressourceId, act.projetId, j));
        if (charge <= 0) continue;
        dispo.consommer(a.ressourceId, j, charge, act.projetId);
        travail.push({ assignationId: a.id, jour: versJour(j), charge, surcharge: 0 });
        total += charge;
        premier ??= j;
        dernier = j;
      }
      courantes.set(a.id, { ...a, resteAFaire: total, charge: a.chargeReelle + total });
      recalcul.calculees.add(a.id);
      activitesTouchees.add(act.id);
      if (premier !== null && dernier !== null) {
        const b = bornesTravail.get(act.id);
        bornesTravail.set(
          act.id,
          b
            ? { debut: Math.min(b.debut, premier), fin: Math.max(b.fin, dernier) }
            : { debut: premier, fin: dernier },
        );
      }
    }
    // dates et charges des activités touchées, toutes assignations comprises
    for (const id of activitesTouchees) {
      const toutes = entree.assignations
        .filter((x) => x.activiteId === id)
        .map((x) => requis(courantes, x.id));
      const charges: Charges = {
        charge: toutes.reduce((s, x) => s + x.charge, 0),
        reel: toutes.reduce((s, x) => s + x.chargeReelle, 0),
        reste: toutes.reduce((s, x) => s + resteDe(x), 0),
      };
      chargesFeuilles.set(id, charges);
      const sortie = sortieActivites.find((x) => x.id === id);
      if (!sortie) continue;
      Object.assign(sortie, charges);
      const b = bornesTravail.get(id);
      if (b) {
        dates.set(id, b);
        sortie.debut = versJour(b.debut);
        sortie.fin = versJour(b.fin);
      }
    }
  };

  // passe A : saisies MAN, puis REGUL ; même départage, sans la clé STARR (D-051 Q3, D-056 Q6) ;
  // puis passe B
  const sansStarr = (id: number) => ({ ...cle(id), starr: false, debutValide: 0 });
  const estMan = (id: number): number => {
    const e = requis(elements, id);
    return Number(e.type === 'activite' && e.mode === 'MAN');
  };
  const ordreA = [...passeA].sort(
    (a, b) => estMan(b) - estMan(a) || comparerCles(sansStarr(a), sansStarr(b)),
  );
  for (const id of ordreA) planifier(id);
  for (const id of ordre) planifier(id);
  passeC();

  // passe finale (SPEC 5.3) : dépendances vers une feuille à dates imposées (REGUL, MAN, ETAL),
  // contrôlées sur les dates planifiées ; drapeau sur la feuille et sur la dépendance
  const drapeauxActivite = new Map(sortieActivites.map((a) => [a.id, a.drapeaux]));
  const sortieDependances: SortieDependance[] = entree.dependances.map((d) => {
    const p = datesNoeud(d.predecesseurId);
    let violee = false;
    for (const f of arbre.feuillesDe(d.successeurId)) {
      const s = dates.get(f);
      if (!p || !s || !(passeA.has(f) || etalees.has(f))) continue;
      const c: Contrainte = { type: d.type, delai: d.delai, debutP: p.debut, finP: p.fin };
      if (dependanceRespectee(calDefaut, c, s.debut, s.fin)) continue;
      violee = true;
      const drapeaux = requis(drapeauxActivite, f);
      if (!drapeaux.includes(DNR)) drapeaux.push(DNR);
    }
    return {
      predecesseurId: d.predecesseurId,
      successeurId: d.successeurId,
      drapeaux: violee ? [DNR] : [],
    };
  });
  sortieDependances.sort(
    (a, b) => a.predecesseurId - b.predecesseurId || a.successeurId - b.successeurId,
  );

  // agrégation : activités parentes, puis projets (sous-projets compris)
  const chargesDe = (ids: readonly number[]): Charges =>
    sommerCharges(ids.flatMap((f) => chargesFeuilles.get(f) ?? []));
  const jour = (n: number | undefined): string | null => (n === undefined ? null : versJour(n));
  /** Drapeaux d'une enveloppe ouverte (D-516), sur les charges et les dates finales. */
  const drapeauxEnveloppe = (id: number, fin: number | undefined): string[] => {
    const e = requis(elements, id);
    if (!enveloppes.has(id) || e.type !== 'activite' || e.close) return [];
    const { reel, reste } = chargesDe(arbre.feuillesDe(id));
    const depasse = e.resteCommun !== undefined && reel + reste > e.resteCommun;
    return [
      ...(fin === undefined ? [] : drapeauxAlap(fin, e)),
      ...(depasse ? ['depassement_enveloppe'] : []),
    ];
  };
  for (const e of entree.elements) {
    if (!arbre.enfants.has(e.id)) continue;
    const d = datesNoeud(e.id);
    sortieActivites.push({
      id: e.id,
      debut: jour(d?.debut),
      fin: jour(d?.fin),
      ...chargesDe(porteursDe(e.id)),
      drapeaux: drapeauxEnveloppe(e.id, d?.fin),
    });
  }
  const parentProjet = new Map(entree.projets.map((p) => [p.id, p.parentId]));
  const dansProjet = (projetId: number, racine: number): boolean => {
    for (let p: number | null = projetId; p !== null; p = parentProjet.get(p) ?? null) {
      if (p === racine) return true;
    }
    return false;
  };
  const sortieProjets: SortieProjet[] = entree.projets.map((p) => {
    const feuilles = porteurs.filter((f) => dansProjet(requis(elements, f).projetId, p.id));
    const d = agregerDates(feuilles.flatMap((f) => dates.get(f) ?? []));
    const c = chargesDe(feuilles);
    return {
      id: p.id,
      debut: jour(d?.debut),
      fin: jour(d?.fin),
      ...c,
      avancement: avancement(c.reel, c.reste),
    };
  });
  sortieProjets.sort((a, b) => a.id - b.id);

  travail.sort((a, b) => a.assignationId - b.assignationId || (a.jour < b.jour ? -1 : 1));
  sortieActivites.sort((a, b) => a.id - b.id);
  avertissements.sort(
    (a, b) =>
      (a.assignationId ?? 0) - (b.assignationId ?? 0) || (a.activiteId ?? 0) - (b.activiteId ?? 0),
  );
  sortieJalons.sort((a, b) => a.id - b.id);
  return {
    travail,
    activites: sortieActivites,
    jalons: sortieJalons,
    projets: sortieProjets,
    avertissements,
    dependances: sortieDependances,
    assignations: entree.assignations
      .map((a) => requis(courantes, a.id))
      .map((a) => ({
        id: a.id,
        reste: resteDe(a),
        ...(recalcul.calculees.has(a.id) ? { charge: a.charge } : {}),
      }))
      .sort((a, b) => a.id - b.id),
  };
}
