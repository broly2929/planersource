import type { Libelles } from '@planersource/engine';
import { TEXTES_FR, type CleServeur, type Textes } from '../langue/textes.js';
import type { Db } from '../db/erreurs.js';
import { lireGantt } from '../planning/gantt.js';
import type { Acteur, Projet } from '../planning/projets.js';
import { produireCsv, type Champ } from './csv.js';

/** Export CSV des coûts d'un projet (SPEC §12.4 point 3, D-229) : lecture seule, jamais la charge vendue. */

/** En-têtes : « Code d'imputation » et « Reste » suivent les libellés en vigueur au moment de l'export (D-400). */
const entetes = (l: Libelles, { t }: Textes): string[] => [
  t('WBS'),
  t('Activité'),
  l.code_imputation,
  t('Charge assignée'),
  t('Charge réelle'),
  l.reste,
  t('Coût planifié'),
  t('Coût imputé'),
  t('Coût réel'),
  t('Taux manquant'),
];

const ouiNon = (b: unknown): CleServeur => (b === true ? 'oui' : 'non');

export async function exporterCouts(
  db: Db,
  user: Acteur,
  projet: Projet,
  jour: string,
  libelles: Libelles,
  textes: Textes = TEXTES_FR,
): Promise<string> {
  // `true` : l'export reprend les charges assignée et réelle ; la route a vérifié que l'utilisateur voit les montants
  // du projet (écriture, ou contrôleur de gestion, D-513).
  const g = await lireGantt(db, user, projet, true, jour);
  const activites = g.elements.filter((e) => e.type === 'activite');
  const totaux = g.projet.totaux as Record<string, unknown>;
  // activités racines : chacune contient déjà sa descendance, part non détaillée d'une enveloppe comprise (D-517)
  const reste = activites
    .filter((e) => e.parent_id === null)
    .reduce((s, e) => s + (e.reste_a_faire as number), 0);
  const lignes: Champ[][] = activites.map((e) => [
    e.wbs as string,
    e.nom as string,
    (e.otp_effectif as string | null) ?? null,
    e.charge_assignee as number,
    e.charge_reelle as number,
    e.reste_a_faire as number,
    e.cout_planifie as number,
    e.cout_impute as number,
    e.cout_reel as number,
    textes.t(ouiNon(e.taux_manquant)),
  ]);
  lignes.push([
    textes.t('Total'),
    null,
    null,
    totaux.charge_assignee as number,
    totaux.charge_reelle as number,
    reste,
    totaux.cout_planifie as number,
    totaux.cout_impute as number,
    totaux.cout_reel as number,
    textes.t(ouiNon(totaux.taux_manquant)),
  ]);
  return produireCsv(entetes(libelles, textes), lignes);
}
