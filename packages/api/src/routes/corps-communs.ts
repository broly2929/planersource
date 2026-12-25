import { z } from 'zod';

/** Date de planning : du 01/01/2000 au 31/12/2099 (SPEC §3, §8 « Bornes de saisie et de charge », D-520). */
export const dateBornee = z.iso.date().refine((d) => d >= '2000-01-01' && d <= '2099-12-31');

/** Longueur maximale d'un nom, la même que dans les champs de l'écran (D-520). */
export const NOM_MAX = 200;

/** Code d'un projet, libellé d'un jour férié (SEC-205, D-528). */
export const TEXTE_COURT_MAX = 200;

/** Nom : espaces de bord retirés, de 1 à 200 caractères. */
export const nomCorps = z.string().trim().min(1).max(NOM_MAX);
