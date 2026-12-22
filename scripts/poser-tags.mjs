// Pose des tags par GitHub Actions (SPEC §13 point 7, D-454). Sans dépendance.
// Usage : node scripts/poser-tags.mjs archive | version (GITHUB_REPOSITORY fourni par GitHub).
// Un tag existant n'est jamais déplacé ni supprimé : aucun push forcé.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEPOTS = { archive: 'broly2929/planersource-archive', version: 'broly2929/planersource' };

/** Lignes `<tag> <empreinte complète>` de docs/tags.txt ; un nom en double est refusé partout. */
export function lireListe(texte) {
  const tags = [];
  const erreurs = [];
  const lignes = texte
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));
  const noms = lignes.map((l) => l.split(/\s+/)[0]);
  for (const [i, ligne] of lignes.entries()) {
    const m = /^(tests-[a-z0-9]+(?:[.-][a-z0-9]+)*)\s+([0-9a-f]{40})$/.exec(ligne);
    if (!m) erreurs.push(`ligne mal formée : ${ligne}`);
    else if (noms.indexOf(m[1]) !== noms.lastIndexOf(m[1]))
      erreurs.push(`nom en double, ligne ${i + 1} de la liste : ${ligne}`);
    else tags.push({ nom: m[1], commit: m[2] });
  }
  return { tags, erreurs };
}

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

function gitOuArret(...args) {
  const r = git(...args);
  if (r.status !== 0) throw new Error(`git ${args[0]} a échoué : ${r.stderr}`);
  return r.stdout.trim();
}

/** Tags du dépôt distant : nom → commit (la ligne `^{}` d'un tag annoté suit et l'emporte). */
function tagsDistants() {
  const tags = new Map();
  for (const l of gitOuArret('ls-remote', '--tags', 'origin').split('\n').filter(Boolean)) {
    const [empreinte, ref] = l.split('\t');
    tags.set(ref.replace('refs/tags/', '').replace(/\^\{\}$/, ''), empreinte);
  }
  return tags;
}

function poser(tags) {
  const erreurs = [];
  const distants = tagsDistants();
  let poses = 0;
  for (const { nom, commit } of tags) {
    const existant = distants.get(nom);
    if (existant === commit) continue;
    if (existant) {
      erreurs.push(`${nom} existe déjà sur ${existant}, non déplacé vers ${commit}`);
      continue;
    }
    if (git('merge-base', '--is-ancestor', commit, 'HEAD').status !== 0) {
      erreurs.push(`${nom} : commit ${commit} absent de l'historique poussé`);
      continue;
    }
    const r = git('push', 'origin', `${commit}:refs/tags/${nom}`);
    if (r.status !== 0) {
      erreurs.push(`${nom} : push refusé : ${r.stderr.trim()}`);
      continue;
    }
    console.log(`posé : ${nom} sur ${commit}`);
    poses += 1;
  }
  console.log(`poser-tags : ${poses} posé(s) sur ${tags.length} demandé(s).`);
  return erreurs;
}

/**
 * Adresses d'`origin` (`url`, `pushurl`) telles qu'écrites dans la configuration, hors redirection `insteadOf` :
 * toutes doivent désigner le dépôt attendu (SEC-162, D-461).
 */
function origineAttendue(depot) {
  const lire = (cle) =>
    git('config', '--get-all', `remote.origin.${cle}`).stdout.split('\n').filter(Boolean);
  const urls = lire('url');
  const attendue = `https://github.com/${depot}`;
  return (
    urls.length > 0 &&
    [...urls, ...lire('pushurl')].every((u) => u === attendue || u === `${attendue}.git`)
  );
}

function executer(mode) {
  if (!Object.hasOwn(DEPOTS, mode ?? '')) return ['usage : poser-tags.mjs archive | version'];
  if (process.env.GITHUB_REPOSITORY !== DEPOTS[mode])
    return [`mode ${mode} réservé au dépôt ${DEPOTS[mode]}`];
  if (!origineAttendue(DEPOTS[mode]))
    return [`adresse d'origin différente du dépôt attendu ${DEPOTS[mode]}`];
  if (mode === 'version') {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
    if (!/^\d+\.\d+\.\d+$/.test(version)) return [`version inattendue : ${version}`];
    return poser([{ nom: `v${version}`, commit: gitOuArret('rev-parse', 'HEAD') }]);
  }
  const { tags, erreurs } = lireListe(readFileSync('docs/tags.txt', 'utf8'));
  return [...erreurs, ...poser(tags)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const erreurs = executer(process.argv[2]);
  // Commandes de workflow GitHub : `%` d'abord, puis `\r` et `\n`.
  for (const e of erreurs)
    console.log(
      `::error title=Tags::${e.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`,
    );
  process.exitCode = erreurs.length > 0 ? 1 : 0;
}
