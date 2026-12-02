import type { Db } from '../db/erreurs.js';
import { libelleExport } from '../db/utilisateurs.js';
import type { ChargeFine, LigneActivite, LigneProjetDetail } from '../charge/regroupement.js';
import { detailParActivite, synthese } from '../charge/regroupement.js';
import { formaterMois, produireCsv, type Champ } from './csv.js';

export type VueCharge = 'synthese' | 'detail-activite';

/**
 * Export du plan de charge (D-241, révise D-160 (3)) : lignes Charge, Disponible, Écart, puis une par projet ; une
 * colonne par mois. Vue « Détail par activité » (D-317, point 7) : après chaque projet, une ligne par activité.
 */
export async function exporterPlanDeCharge(
  db: Db,
  fines: ChargeFine,
  vue: VueCharge,
): Promise<string> {
  const plan = vue === 'synthese' ? synthese(fines) : detailParActivite(fines);
  const { rows: equipes } = await db.query<{ id: number; nom: string }>(
    'SELECT id, nom FROM equipe',
  );
  const noms = new Map(equipes.map((e) => [e.id, e.nom]));
  const entetes = ['Ressource', 'Équipe', 'Ligne', ...plan.mois.map((m) => formaterMois(m))];
  const lignes: Champ[][] = [];
  for (const r of plan.ressources) {
    const ressource = libelleExport(r.nom, r.actif);
    const equipe = r.equipe_id === null ? '' : (noms.get(r.equipe_id) ?? '');
    lignes.push([ressource, equipe, 'Charge', ...r.mois.map((m) => m.charge)]);
    lignes.push([ressource, equipe, 'Disponible', ...r.mois.map((m) => m.disponible)]);
    lignes.push([ressource, equipe, 'Écart', ...r.mois.map((m) => m.ecart)]);
    for (const p of r.projets) {
      const libelle = p.code === null ? 'Autres projets' : `${p.code} · ${p.nom}`;
      lignes.push([ressource, equipe, libelle, ...p.mois.map((m) => m.charge)]);
      const activites: LigneActivite[] = 'activites' in p ? (p as LigneProjetDetail).activites : [];
      for (const a of activites) {
        const ligne = `${p.code} · ${a.wbs} ${a.nom}`;
        lignes.push([ressource, equipe, ligne, ...a.mois.map((m) => m.charge)]);
      }
    }
  }
  return produireCsv(entetes, lignes);
}
