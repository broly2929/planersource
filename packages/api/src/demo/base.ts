export const NOM_BASE_DEMO = 'planersource_demo';

/** URL de la base de démonstration : même serveur, nom de base remplacé (D-117 (1)). */
export function urlBaseDemo(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.pathname = `/${NOM_BASE_DEMO}`;
  return url.toString();
}

/** Refus si le nom de base ne finit pas par `_demo` : rien d'autre ne doit être supprimé. */
export function exigerBaseDemo(url: string): void {
  const nom = new URL(url).pathname.slice(1);
  if (!nom.endsWith('_demo')) {
    throw new Error(`Refus : la base « ${nom} » ne finit pas par _demo`);
  }
}

/** Base du jeu de démonstration BL (D-351) : séparée de `planersource_demo`. */
export const NOM_BASE_DEMO_BL = 'planersource_demo_bl';

/** URL de la base BL : même serveur, nom de base remplacé. */
export function urlBaseDemoBl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.pathname = `/${NOM_BASE_DEMO_BL}`;
  return url.toString();
}

/** Refus si le nom de base ne finit pas par `_demo_bl` : rien d'autre ne doit être supprimé. */
export function exigerBaseDemoBl(url: string): void {
  const nom = new URL(url).pathname.slice(1);
  if (!nom.endsWith('_demo_bl')) {
    throw new Error(`Refus : la base « ${nom} » ne finit pas par _demo_bl`);
  }
}

/** Base du jeu de démonstration « grand projet » (D-427) : séparée des autres jeux. */
export const NOM_BASE_DEMO_PROGRAMME = 'planersource_demo_programme';

/** URL de la base du programme : même serveur, nom de base remplacé. */
export function urlBaseDemoProgramme(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.pathname = `/${NOM_BASE_DEMO_PROGRAMME}`;
  return url.toString();
}

/** Refus si le nom de base ne finit pas par `_demo_programme` : rien d'autre ne doit être supprimé. */
export function exigerBaseDemoProgramme(url: string): void {
  const nom = new URL(url).pathname.slice(1);
  if (!nom.endsWith('_demo_programme')) {
    throw new Error(`Refus : la base « ${nom} » ne finit pas par _demo_programme`);
  }
}
