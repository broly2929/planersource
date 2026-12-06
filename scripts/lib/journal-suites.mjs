// Journal des suites complètes (D-193 (4)) : docs/journal-suites.jsonl, suivi par git, ajout seulement.
// Une ligne JSON par évènement : `debut` avant le lancement, `fin` après. Le compte des suites d'un lot
// est le nombre de lignes `debut` : une suite interrompue compte.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export class SuiteRefusee extends Error {
  constructor(message) {
    super(message);
    this.name = 'SuiteRefusee';
  }
}

function lignes(chemin) {
  if (!existsSync(chemin)) return [];
  return readFileSync(chemin, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '');
}

/** Nom de lot normalisé (D-194 (5)) : minuscules, espaces retirés. */
export function normaliserLot(lot) {
  return String(lot).toLowerCase().replace(/\s+/g, '');
}

export function lireJournal(chemin) {
  return lignes(chemin).map((l) => JSON.parse(l));
}

/** Lignes brutes du journal pour ce lot, dans l'ordre. */
export function lignesDuLot(chemin, lot) {
  const cible = normaliserLot(lot);
  return lignes(chemin).filter((l) => normaliserLot(JSON.parse(l).lot ?? '') === cible);
}

/** Lève SuiteRefusee si le lot a déjà une suite au journal et que la justification est vide. */
export function verifierLot(chemin, lot, justification) {
  const cible = normaliserLot(lot);
  const debuts = lireJournal(chemin).filter(
    (e) => e.evenement === 'debut' && normaliserLot(e.lot ?? '') === cible,
  );
  if (debuts.length === 0) return;
  if (typeof justification === 'string' && justification.trim() !== '') return;
  const deja = debuts.map((d) => `${d.date} ${d.commit}`).join(' ; ');
  throw new SuiteRefusee(
    `Le lot « ${cible} » a déjà ${debuts.length} suite(s) complète(s) au journal (${deja}). ` +
      'Une suite de plus exige --justification "<texte>" (D-193 (4)).',
  );
}

/** Ajoute une ligne JSON terminée par un saut de ligne, sans toucher aux octets existants. */
export function ajouterEvenement(chemin, evenement) {
  const brut = existsSync(chemin) ? readFileSync(chemin, 'utf8') : '';
  const prefixe = brut !== '' && !brut.endsWith('\n') ? '\n' : '';
  appendFileSync(chemin, `${prefixe}${JSON.stringify(evenement)}\n`);
}

const arrondi = (ms) => Math.round(ms / 100) / 10;

// Nombres de tests (D-391) : lus dans les rapports JSON des outils, jamais dans le texte affiché.
const entier = (v) => Number.isInteger(v) && v >= 0;

/** Nombres valides : quatre entiers positifs ou nuls, somme égale au total ; sinon null. */
function nombresValides(n) {
  if (!n || typeof n !== 'object') return null;
  const { reussis, echoues, ignores, total } = n;
  if (![reussis, echoues, ignores, total].every(entier)) return null;
  if (reussis + echoues + ignores !== total) return null;
  return { reussis, echoues, ignores, total };
}

/** Rapport vitest `--reporter=json` : ignorés = pending + todo. */
export function nombresVitest(rapport) {
  if (!rapport || typeof rapport !== 'object') return null;
  const { numPassedTests, numFailedTests, numPendingTests, numTodoTests, numTotalTests } = rapport;
  if (!entier(numPendingTests) || !entier(numTodoTests)) return null;
  return nombresValides({
    reussis: numPassedTests,
    echoues: numFailedTests,
    ignores: numPendingTests + numTodoTests,
    total: numTotalTests,
  });
}

/** Rapport Playwright `json` : réussis = expected + flaky. */
export function nombresPlaywright(rapport) {
  const stats = rapport && typeof rapport === 'object' ? rapport.stats : undefined;
  if (!stats || typeof stats !== 'object') return null;
  const { expected, flaky, unexpected, skipped } = stats;
  if (![expected, flaky, unexpected, skipped].every(entier)) return null;
  return {
    reussis: expected + flaky,
    echoues: unexpected,
    ignores: skipped,
    total: expected + flaky + unexpected + skipped,
  };
}

/** Lit un rapport JSON et en tire les nombres ; null si absent ou illisible. */
export function lireRapport(chemin, lecteur) {
  try {
    return lecteur(JSON.parse(readFileSync(chemin, 'utf8')));
  } catch {
    return null;
  }
}

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Commandes réelles de la suite, chacune avec son rapport JSON dans `dossier`. */
export function commandesSuite(dossier) {
  const rv = join(dossier, 'vitest.json');
  const re = join(dossier, 'e2e.json');
  return {
    vitest: {
      commande: 'npm',
      args: ['test', '--', '--reporter=default', '--reporter=json', `--outputFile.json=${rv}`],
      cwd: RACINE,
      env: {},
      rapport: rv,
      lecteur: nombresVitest,
    },
    e2e: {
      commande: 'npm',
      args: ['run', 'test', '-w', '@planersource/e2e', '--', '--reporter=list,json'],
      cwd: RACINE,
      env: { PLAYWRIGHT_JSON_OUTPUT_NAME: re },
      rapport: re,
      lecteur: nombresPlaywright,
    },
  };
}

/** Statut d'un outil : erreur si nombres illisibles ; vert si code 0, échoués 0, total > 0 et réussis > 0 (D-392). */
function bilan(outil, r) {
  const n = nombresValides(r.nombres);
  if (n === null) {
    outil.statut = 'erreur';
    return 'erreur';
  }
  Object.assign(outil, n);
  outil.statut = r.code === 0 && n.echoues === 0 && n.total > 0 && n.reussis > 0 ? 'vert' : 'rouge';
  return outil.statut;
}

const texteNombres = (o) => {
  if (!o || o.statut === 'non lancé') return 'non lancé';
  const n = nombresValides(o);
  return n === null
    ? 'inconnu'
    : `réussis ${n.reussis}, échoués ${n.echoues}, ignorés ${n.ignores}, total ${n.total}`;
};

/** Résumé lisible des nombres d'une ligne `fin` ; « inconnu » si absents (anciennes entrées). */
export function resumeNombres(fin) {
  return `vitest : ${texteNombres(fin.vitest)} ; e2e : ${texteNombres(fin.e2e)}`;
}

/** Affichage de --lister : lignes brutes du lot, et sous chaque ligne `fin` ses nombres. */
export function afficherLot(chemin, lot) {
  const brutes = lignesDuLot(chemin, lot);
  if (brutes.length === 0) return `aucune suite complète au journal pour le lot « ${lot} »`;
  return brutes
    .flatMap((l) => {
      const e = JSON.parse(l);
      return e.evenement === 'fin' ? [l, `  nombres : ${resumeNombres(e)}`] : [l];
    })
    .join('\n');
}

export async function executerSuite({
  chemin,
  lot,
  justification,
  commit,
  arbrePropre,
  runner,
  horloge = () => performance.now(),
  date = () => new Date().toISOString(),
}) {
  lot = normaliserLot(lot);
  verifierLot(chemin, lot, justification);
  if (runner.preControle) {
    // D-198 (1) : avant la ligne `debut` ; un échec ne consomme pas la suite.
    const rp = await runner.preControle();
    if (rp.code !== 0) {
      return {
        code: 1,
        resultat: 'pré-contrôle en échec',
        message:
          'Pré-contrôle en échec : un test structurel rapide est rouge (D-198 (1)). ' +
          'Aucune suite lancée, journal inchangé ; corriger puis relancer.' +
          (rp.sortie ? `\n${rp.sortie}` : ''),
      };
    }
  }
  const texte = typeof justification === 'string' ? justification.trim() : '';
  ajouterEvenement(chemin, {
    evenement: 'debut',
    date: date(),
    commit,
    arbre_propre: arbrePropre,
    lot,
    ...(texte === '' ? {} : { justification: texte }),
  });

  const vitest = { statut: 'non lancé', duree_s: 0 };
  const e2e = { statut: 'non lancé', duree_s: 0 };
  let courant = vitest;
  let resultat = 'vert';
  try {
    const t0 = horloge();
    const rv = await runner.vitest();
    vitest.duree_s = arrondi(horloge() - t0);
    const sv = bilan(vitest, rv);
    if (sv !== 'vert') {
      resultat = sv === 'erreur' ? 'erreur vitest' : 'échec vitest';
    } else {
      courant = e2e;
      const t1 = horloge();
      const re = await runner.e2e();
      e2e.duree_s = arrondi(horloge() - t1);
      const se = bilan(e2e, re);
      if (se !== 'vert') resultat = se === 'erreur' ? 'erreur e2e' : 'échec e2e';
    }
  } catch {
    courant.statut = 'interrompu';
    resultat = 'interrompu';
  }
  ajouterEvenement(chemin, { evenement: 'fin', date: date(), commit, lot, vitest, e2e, resultat });
  return { code: resultat === 'vert' ? 0 : 1, resultat };
}
