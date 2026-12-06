// Signatures du journal des suites complètes (D-193 (4)). Implémentation : journal-suites.mjs.
export interface Evenement {
  evenement: 'debut' | 'fin';
  lot: string;
  date: string;
  commit: string;
  justification?: string;
  resultat?: string;
  vitest?: { statut: string; duree_s: number } & Partial<Nombres>;
  e2e?: { statut: string; duree_s: number } & Partial<Nombres>;
}
/** Nombres de tests lus dans le rapport JSON d'un outil (D-391). */
export interface Nombres {
  reussis: number;
  echoues: number;
  ignores: number;
  total: number;
}
export type Lecteur = (rapport: unknown) => Nombres | null;
export function nombresVitest(rapport: unknown): Nombres | null;
export function nombresPlaywright(rapport: unknown): Nombres | null;
/** Nombres d'un rapport JSON sur disque ; null si absent ou illisible. */
export function lireRapport(chemin: string, lecteur: Lecteur): Nombres | null;
export interface CommandeSuite {
  commande: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  rapport: string;
  lecteur: Lecteur;
}
export function commandesSuite(dossier: string): { vitest: CommandeSuite; e2e: CommandeSuite };
/** « vitest : réussis …, échoués …, ignorés …, total … ; e2e : … » ; « inconnu » si absents. */
export function resumeNombres(fin: Pick<Evenement, 'vitest' | 'e2e'>): string;
/** Affichage de --lister : lignes du lot, et sous chaque ligne `fin` ses nombres. */
export function afficherLot(chemin: string, lot: string): string;
export class SuiteRefusee extends Error {}
/** Minuscules, espaces retirés (D-194 (5)). */
export function normaliserLot(lot: string): string;
export interface Runner {
  /** Pré-contrôle (D-198 (1)) : lancé avant la ligne `debut` ; un échec n'écrit rien au journal. */
  preControle?(): Promise<{ code: number; sortie?: string }>;
  /** `nombres` absents ou illisibles : statut « erreur », jamais « vert » (D-391). */
  vitest(): Promise<{ code: number; nombres?: unknown }>;
  e2e(): Promise<{ code: number; nombres?: unknown }>;
}
export function lireJournal(chemin: string): Evenement[];
/** Lignes brutes du journal pour ce lot, dans l'ordre. */
export function lignesDuLot(chemin: string, lot: string): string[];
/** Lève SuiteRefusee si le lot a déjà une suite au journal et que la justification est vide. */
export function verifierLot(chemin: string, lot: string, justification?: string): void;
/** Ajoute une ligne JSON terminée par un saut de ligne, sans toucher aux octets existants. */
export function ajouterEvenement(chemin: string, evenement: object): void;
export function executerSuite(options: {
  chemin: string;
  lot: string;
  justification?: string;
  commit: string;
  arbrePropre: boolean;
  runner: Runner;
  horloge?: () => number;
  date?: () => string;
}): Promise<{ code: number; resultat: string; message?: string }>;
