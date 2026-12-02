// Suppression d'un utilisateur (D-326, SPEC §2 « Suppression d'un utilisateur » point 6) : textes des refus 422.
// Fonctions pures, aucune dépendance au DOM.

export interface MotifsBlocage {
  chef_projet?: { id: number; code: string; nom: string }[];
  reste_a_faire?: {
    activites: {
      id: number;
      wbs: string;
      nom: string;
      projet_id: number;
      projet_code: string;
      reste: number;
    }[];
    total: number;
  };
  feuille_soumise?: { lundi: string }[];
}

export interface RefusSuppression {
  code?: string;
  motifs?: MotifsBlocage;
}

/** AAAA-MM-JJ → JJ/MM/AAAA. */
const jjmmaaaa = (jour: string): string => jour.split('-').reverse().join('/');

/** Nombre à virgule, deux décimales au plus. */
const nombre = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');

/** Lignes du message d'un refus de suppression : une ligne pour `soi_meme` et `dernier_administrateur`, sinon une par motif. */
export function lignesRefusSuppression(nom: string, refus: RefusSuppression): string[] {
  if (refus.code === 'soi_meme') return ['Vous ne pouvez pas vous supprimer.'];
  if (refus.code === 'dernier_administrateur') return ['Il doit rester un administrateur actif.'];
  if (refus.code !== 'utilisateur_bloque') return [];
  const lignes = [`${nom} ne peut pas être supprimé.`];
  const {
    chef_projet: projets,
    reste_a_faire: reste,
    feuille_soumise: feuilles,
  } = refus.motifs ?? {};
  if (projets) lignes.push(`Chef des projets : ${projets.map((p) => p.code).join(', ')}`);
  if (reste) {
    const n = reste.activites.length;
    const liste = reste.activites.map((a) => `${a.wbs} ${a.nom} (${a.projet_code})`).join(', ');
    lignes.push(
      `Reste à faire : ${nombre(reste.total)} j sur ${n} ${n > 1 ? 'activités' : 'activité'} : ${liste}`,
    );
  }
  if (feuilles) {
    lignes.push(
      `Feuilles soumises non validées : semaines du ${feuilles.map((f) => jjmmaaaa(f.lundi)).join(', ')}`,
    );
  }
  return lignes;
}
