import { joursDepuis } from '../dates.js';
import { plafondAssignation } from '../charge.js';
import { semaineDe } from '../disponibilite.js';
import type { Disponibilites } from '../disponibilite.js';
import type { Pose } from '../remplissage.js';
import type { PeriodeEfficacite } from '../types.js';

/** Efficacité par défaut et bornes, en centièmes (SPEC §5.6 « EQUIPE », D-445). */
export const EFFICACITE_DEFAUT = 100;
export const EFFICACITE_MIN = 1;
export const EFFICACITE_MAX = 1000;

interface Periode {
  debut: number;
  fin: number;
  valeur: number;
}

const compiler = (p: PeriodeEfficacite): Periode => ({
  debut: p.debut === undefined ? Number.NEGATIVE_INFINITY : joursDepuis(p.debut),
  fin: p.fin === undefined ? Number.POSITIVE_INFINITY : joursDepuis(p.fin),
  valeur: p.valeur,
});

/** Périodes refusées (entree_invalide) : valeur hors de 1 à 1000 ou non entière, fin avant début, chevauchement. */
export function efficacitesInvalides(periodes: readonly PeriodeEfficacite[]): boolean {
  const ps = periodes.map(compiler).sort((a, b) => a.debut - b.debut);
  return ps.some(
    (p, i) =>
      !Number.isInteger(p.valeur) ||
      p.valeur < EFFICACITE_MIN ||
      p.valeur > EFFICACITE_MAX ||
      p.fin < p.debut ||
      (i > 0 && (ps[i - 1] as Periode).fin >= p.debut),
  );
}

/** Efficacité d'une ressource un jour donné : valeur de la période qui le couvre, 100 sinon. */
function efficaciteDuJour(periodes: readonly Periode[], jour: number): number {
  for (const p of periodes) {
    if (jour >= p.debut && jour <= p.fin) return p.valeur;
  }
  return EFFICACITE_DEFAUT;
}

export interface MembreEquipe {
  id: number;
  ressourceId: number;
  taux: number;
  efficacites: readonly PeriodeEfficacite[];
}

export interface ResultatEquipe {
  /** poses par assignation */
  poses: Map<number, Pose[]>;
  /** charge commune non épuisée, en dix-millièmes de jour produit */
  pot: number;
}

/**
 * Remplissage d'une charge commune (SPEC §5.6 « EQUIPE », D-445) sur `jours`, dans l'ordre donné (croissant ou
 * décroissant) : chaque jour, membres par identifiant d'assignation croissant ; occupation = min(posable du
 * jour, plafond d'assignation) ; production = occupation × efficacité (dix-millièmes) ; au dernier membre utile,
 * occupation ramenée au plus petit nombre de centièmes qui épuise le pot. Ne consomme rien.
 */
export function remplirEquipe(
  dispo: Disponibilites,
  projetId: number,
  membres: readonly MembreEquipe[],
  resteCommun: number,
  jours: Iterable<number>,
): ResultatEquipe {
  const ordonnes = [...membres].sort((a, b) => a.id - b.id);
  // périodes compilées une fois par membre (et non à chaque jour)
  const periodes = new Map(ordonnes.map((m) => [m.id, m.efficacites.map(compiler)]));
  const poses = new Map<number, Pose[]>(ordonnes.map((m) => [m.id, []]));
  // charge posée par le remplissage en cours, non décomptée, par membre et par semaine (plafond de projet)
  const semaines = new Map<string, number>();
  let pot = resteCommun * 100;
  if (pot <= 0 || ordonnes.length === 0) return { poses, pot: Math.max(0, pot) };
  for (const jour of jours) {
    for (const m of ordonnes) {
      const cle = `${m.id}:${semaineDe(jour)}`;
      const deja = semaines.get(cle) ?? 0;
      const plafond = plafondAssignation(dispo.capaciteDuJour(m.ressourceId, jour), m.taux);
      let occupation = Math.min(dispo.posable(m.ressourceId, projetId, jour, deja), plafond);
      if (occupation <= 0) continue;
      const efficacite = efficaciteDuJour(periodes.get(m.id) ?? [], jour);
      if (occupation * efficacite >= pot) {
        occupation = Math.ceil(pot / efficacite);
        pot = 0;
      } else {
        pot -= occupation * efficacite;
      }
      (poses.get(m.id) as Pose[]).push({ jour, charge: occupation, surcharge: 0 });
      semaines.set(cle, deja + occupation);
      if (pot === 0) return { poses, pot };
    }
  }
  return { poses, pot };
}

/** Jours de `debut` à `fin` inclus, croissants. */
export function* joursCroissants(debut: number, fin: number): Generator<number> {
  for (let j = debut; j <= fin; j += 1) yield j;
}

/** Jours de `fin` à `debut` inclus, décroissants. */
export function* joursDecroissants(fin: number, debut: number): Generator<number> {
  for (let j = fin; j >= debut; j -= 1) yield j;
}
