// Lot droits-matrice (D-395) : garde-fou des montants. GFM-1, GFM-2 (docs/tests.md, section « Lot droits-matrice »).
// Règle recopiée de SPEC §2 « Matrice des droits (D-395) » : la visibilité des montants d'un projet est décidée par
// une seule fonction (`voitMontants`, `droits/montants.ts`) ; administrateur oui ; chef de projet dans sa portée
// d'écriture seulement ; leader métier et rôle ressource jamais.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fautesGardeFou, lireModules, type Module } from './garde-fou-montants.js';

const SRC = join(import.meta.dirname, '../src');

/**
 * Liste blanche : modules qui produisent des clés de montant sans répondre à un utilisateur. La décision de
 * visibilité est prise par l'appelant (une route ou un module qui appelle la fonction unique) et leur arrive en
 * paramètre ou par la liste des projets à lire.
 */
const BLANCHE = new Set([
  // Fonctions pures de calcul ou de mise en forme, sans accès base (mesures, valorisation, tableau partagé avec
  // l'écran, entrées d'un arrêté) : D-337, D-339.
  'charge/mesures.ts',
  'charge/tableau.ts',
  'charge/arrete-entrees.ts',
  // Révision GFM-1-r7 (D-522, D-271) : tableau de la comparaison bilan / direct, fonctions pures.
  'charge/comparaison.ts',
  // Calcul des coûts d'un projet (Gantt, export des coûts) et des coûts mensuels : lecture sur des projets déjà
  // autorisés par l'appelant (`gantt.ts`, `export/couts.ts`, routes).
  'planning/couts.ts',
  'planning/couts-mensuels.ts',
  // Vue d'une activité et d'un élément : la visibilité arrive en paramètre (`finances`), décidée par la route.
  'planning/vendu.ts',
  'planning/elements.ts',
  // Lecture et écriture des taux d'une ressource et d'une équipe : la route décide (rôle par la fonction unique,
  // portée par ressource, `ressourcesEnPortee`, §12.1 point 7).
  'planning/taux.ts',
  'planning/taux-equipe.ts',
  // Copie d'un projet : écrit la charge vendue (§11.2), n'en renvoie aucune.
  'planning/copie.ts',
  // Historique d'un projet : la visibilité de `charge_vendue` arrive en paramètre, décidée par la route.
  // D-396 (ratification de D-395 (6) (iii)) : `GET /api/historique` renvoie le `montant` des entités `taux` et
  // `taux_equipe` sans appeler `voitMontants` ; il reste réservé à l'administrateur (`requireAdmin`), seul rôle à
  // voir les taux de toutes les ressources et équipes.
  'planning/historique.ts',
  // Jeux de démonstration : écrivent des données, ne répondent à aucun utilisateur.
  'demo/remplir.ts',
  'demo/remplir-bl.ts',
  // Révision GFM-1-r2 (D-429, D-271) : jeu de démonstration grand projet (D-427), écrit des taux, ne répond à personne.
  'demo/remplir-programme.ts',
  // Révision GFM-1-r1 (D-395, D-271) : export des coûts d'un projet ; les montants viennent de `lireGantt`, qui appelle
  // la fonction unique, et la route `export-couts.ts` filtre par `roleVoitMontants` et l'écriture sur le projet.
  'export/couts.ts',
  // Révision GFM-1-r4 (D-472, D-271) : dictionnaire anglais du serveur, en-têtes « Coût… » et « Vendu… » traduits ; des
  // textes seuls, aucune valeur.
  'langue/en.ts',
]);

/** Routes qui importent un producteur pour une autre fonction, sans renvoyer de montant. */
const ROUTES_SANS_MONTANT = new Set<string>([
  // `ressourcesEnPortee`, `lireRessource` (planning/taux.ts) : droits d'écriture des absences, aucun taux renvoyé.
  'routes/absences.ts',
  // `lireActivite` (planning/elements.ts), écriture de l'historique : réponses sans vendu ni coût.
  'routes/assignations.ts',
  'routes/saisies.ts',
  // Écriture de l'historique (planning/historique.ts) seulement.
  'routes/dependances.ts',
  'routes/equipes.ts',
  'routes/parametres.ts',
  // Catalogue des colonnes du tableau (charge/tableau.ts) : validation d'un modèle de vue, aucune donnée lue.
  'routes/modeles-vue.ts',
  // Copie (planning/copie.ts) : écrit la charge vendue, la vue d'un projet n'en porte pas.
  'routes/projets.ts',
  // Révision GFM-1-r3 (D-446, D-271) : efficacités ; `chefLitTaux`, `lireRessource` (planning/taux.ts) : portée et
  // existence de la ressource, aucun taux renvoyé.
  'routes/efficacites.ts',
  // Révision GFM-1-r5 (D-495, D-271) : situations ; `lireRessource` (planning/taux.ts) : existence de la ressource.
  'routes/situations.ts',
  // Révision GFM-1-r6 (D-497, D-271) : champs libres ; écriture de l'historique, aucun taux lu.
  'routes/champs-libres.ts',
  // Révision GFM-1-r1 (D-395, D-271) : export des imputations ; `lirePlanning` sans écriture (WBS et ordre seulement).
  'export/imputations.ts',
]);

describe('Garde-fou des montants (D-395)', () => {
  it('GFM-1-r7 : tout module qui produit une clé de montant appelle la fonction unique de droits/montants.ts', () => {
    expect(fautesGardeFou(lireModules(SRC), BLANCHE, ROUTES_SANS_MONTANT)).toEqual([]);
  });

  it('GFM-2 : le détecteur refuse les formes fautives (clé sans import, import sans emploi, fonction de visibilité ailleurs) et accepte les formes correctes', () => {
    const montants: Module = {
      chemin: 'droits/montants.ts',
      source:
        'export function voitMontants(a, p) { return p; }\nexport function roleAMontants(a) { return voitMontants(a, true); }',
    };
    const verifier = (m: Module, blanche: string[] = []) =>
      fautesGardeFou([montants, m], new Set(blanche), new Set());
    // Clé de montant sans import.
    expect(verifier({ chemin: 'routes/a.ts', source: 'return { cout: 1 };' })).toHaveLength(1);
    // Clé en chaîne sans import.
    expect(
      verifier({ chemin: 'planning/b.ts', source: "const c = ['charge_vendue'];" }),
    ).toHaveLength(1);
    // Import sans emploi.
    expect(
      verifier({
        chemin: 'routes/a.ts',
        source: "import { voitMontants } from '../droits/montants.js';\nreturn { marge: 1 };",
      }),
    ).toHaveLength(1);
    // Fonction de visibilité définie ailleurs.
    expect(
      verifier({
        chemin: 'planning/c.ts',
        source: 'export function voitFinances(u, p) { return p; }',
      }),
    ).toHaveLength(1);
    // Fonction du module des montants qui n'appelle pas voitMontants.
    expect(
      fautesGardeFou(
        [
          {
            chemin: 'droits/montants.ts',
            source: 'export function voitMontants() {}\nexport function autre() { return 1; }',
          },
        ],
        new Set(),
        new Set(),
      ),
    ).toHaveLength(1);
    // Route qui importe un producteur sans appel.
    expect(
      fautesGardeFou(
        [
          montants,
          { chemin: 'planning/p.ts', source: 'export const x = { montant: 1 };' },
          { chemin: 'routes/r.ts', source: "import { x } from '../planning/p.js';\nreturn x;" },
        ],
        new Set(['planning/p.ts']),
        new Set(),
      ),
    ).toHaveLength(1);
    // Fonction qui applique une décision reçue : permise.
    expect(
      verifier({
        chemin: 'planning/f.ts',
        source: 'export function masquerFinances(e, voit) { return voit ? e : {}; }',
      }),
    ).toEqual([]);
    // Formes correctes : import et appel ; passage en preHandler ; liste blanche ; transtypage SQL ; commentaire.
    expect(
      verifier({
        chemin: 'routes/g.ts',
        source:
          "import { roleAMontants } from '../droits/montants.js';\napp.get('/x', { preHandler: roleAMontants }, () => ({ montant: 1 }));",
      }),
    ).toEqual([]);
    expect(
      verifier({
        chemin: 'routes/a.ts',
        source:
          "import { voitMontants } from '../droits/montants.js';\nif (voitMontants(u, p)) return { taux_manquant: true };",
      }),
    ).toEqual([]);
    expect(
      verifier({ chemin: 'charge/pur.ts', source: 'return { cout: 1 };' }, ['charge/pur.ts']),
    ).toEqual([]);
    expect(
      verifier({
        chemin: 'planning/d.ts',
        source: "const q = 'SELECT a.charge_vendue::text AS charge_vendue';",
      }),
    ).toEqual([]);
    expect(
      verifier({ chemin: 'planning/e.ts', source: '// renvoie { cout: … }\nreturn 1;' }),
    ).toEqual([]);
  });
});
