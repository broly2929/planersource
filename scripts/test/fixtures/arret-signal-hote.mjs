// Hôte de test (SUI-18, SUI-19) : reproduit le câblage de suite-complete.mjs sans base ni journal.
// Écrit sur stdout « dossier=<chemin> » et « enfant=<pid> », puis attend un signal.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installerArretSignal } from '../../lib/arret-signal.mjs';

const dossier = mkdtempSync(join(tmpdir(), 'suite-complete-'));
const enfants = new Set();
const enfant = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
enfants.add(enfant);
installerArretSignal({ dossier, enfants });
console.log(`dossier=${dossier}`);
console.log(`enfant=${enfant.pid}`);
setInterval(() => {}, 1000);
