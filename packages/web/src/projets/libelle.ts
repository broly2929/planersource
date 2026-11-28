// Libellé d'un projet dans un tableau (lisibilité, D-285 ; SPEC §6 « Lisibilité » point 2).

export interface ProjetNomme {
  id: number;
  code: string;
  nom: string;
}

export interface LibelleProjet {
  /** Texte affiché : le nom, ou « <nom> (<code>) » si un autre projet du tableau porte le même nom. */
  texte: string;
  /** Infobulle (`title`) : le code, unique. */
  titre: string;
}

/** Libellés des projets d'un même tableau, par identifiant ; un projet répété compte pour un. */
export function libellesProjets(projets: ProjetNomme[]): Map<number, LibelleProjet> {
  const parId = new Map<number, ProjetNomme>();
  for (const p of projets) parId.set(p.id, p);
  const parNom = new Map<string, number>();
  for (const p of parId.values()) parNom.set(p.nom, (parNom.get(p.nom) ?? 0) + 1);
  return new Map(
    [...parId.values()].map((p) => [
      p.id,
      { texte: (parNom.get(p.nom) ?? 0) > 1 ? `${p.nom} (${p.code})` : p.nom, titre: p.code },
    ]),
  );
}
