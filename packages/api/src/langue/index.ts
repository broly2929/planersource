/** Langues de l'application (SPEC §8 « Paramètres (param, D-374) » point 12, D-470). */
export const LANGUES = ['fr', 'en'] as const;
export type Langue = (typeof LANGUES)[number];
