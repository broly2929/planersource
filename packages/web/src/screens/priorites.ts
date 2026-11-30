/** Ligne de `GET /api/priorites` : dernière modification de la priorité d'une activité (D-313). */
export interface DerniereModification {
  quand: string;
  auteur: string;
  ancienne: number;
  nouvelle: number;
}

const deux = (n: number) => String(n).padStart(2, '0');

/** « <JJ/MM/AAAA> par <auteur> : <ancienne> → <nouvelle> » (jour local du navigateur) ; « — » sans modification. */
export function phraseDerniereModification(d: DerniereModification | null): string {
  if (d === null) return '—';
  const jour = new Date(d.quand);
  const date = Number.isNaN(jour.getTime())
    ? d.quand
    : `${deux(jour.getDate())}/${deux(jour.getMonth() + 1)}/${jour.getFullYear()}`;
  return `${date} par ${d.auteur} : ${d.ancienne} → ${d.nouvelle}`;
}
