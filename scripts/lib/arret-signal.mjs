// Arrêt par signal de la suite complète (BKL-D19, D-406) : SIGINT et SIGTERM arrêtent les processus enfants
// (vitest, Playwright), suppriment le dossier temporaire des rapports, puis sortent avec le code habituel du signal
// (130 pour SIGINT, 143 pour SIGTERM). Le journal n'est pas touché : aucune ligne `fin` n'est écrite.
import { rmSync } from 'node:fs';

const CODES = { SIGINT: 130, SIGTERM: 143 };

export function installerArretSignal({ dossier, enfants, quitter = (code) => process.exit(code) }) {
  const gestionnaires = {};
  for (const [signal, code] of Object.entries(CODES)) {
    gestionnaires[signal] = () => {
      for (const enfant of enfants) {
        if (enfant.exitCode === null && enfant.signalCode === null) enfant.kill('SIGTERM');
      }
      rmSync(dossier, { recursive: true, force: true });
      quitter(code);
    };
    process.on(signal, gestionnaires[signal]);
  }
  return () => {
    for (const [signal, g] of Object.entries(gestionnaires)) process.off(signal, g);
  };
}
