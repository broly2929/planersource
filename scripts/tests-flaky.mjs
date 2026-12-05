// D-366 : annotations des e2e « flaky » (échec puis réussite à la relance) lues dans le JSON de Playwright.
// Sans dépendance. Sort toujours avec 0 : un flaky ne fait jamais échouer la CI.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', 'e2e', 'test-results');
const arg = (nom, defaut) => {
  const i = process.argv.indexOf(nom);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut;
};
const json = arg('--json', join(racine, 'resultats.json'));
const sortie = arg('--sortie', racine);

if (!existsSync(json)) {
  console.log(`tests-flaky : ${json} absent, rien à annoter.`);
  process.exit(0);
}

const flakys = [];
const parcourir = (suite) => {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      if (t.status !== 'flaky') continue;
      const premier = (t.results ?? []).find((r) => r.status !== 'passed');
      const msg = (premier?.error?.message ?? 'message absent')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
      flakys.push(`${spec.file}:${spec.line} › ${spec.title} (1er essai : ${msg})`);
    }
  }
  for (const s of suite.suites ?? []) parcourir(s);
};
for (const s of JSON.parse(readFileSync(json, 'utf8')).suites ?? []) parcourir(s);

for (const l of flakys) console.log(`::warning title=E2E flaky::${l}`);
mkdirSync(sortie, { recursive: true });
if (flakys.length > 0) writeFileSync(join(sortie, 'flaky.txt'), flakys.join('\n') + '\n');
console.log(`tests-flaky : ${flakys.length} flaky.`);
