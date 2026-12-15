import { NOM_BASE_DEMO_PROGRAMME } from './base.js';
import type { ResumeDemoProgramme } from './remplir-programme.js';

/** Message affiché à la fin de `npm run demo:programme` (D-427). */
export function messageDemoProgramme(jour: string, resume: ResumeDemoProgramme): string {
  const c = resume.comptes;
  return `Base ${NOM_BASE_DEMO_PROGRAMME} prête (jour J : ${jour}, ${resume.personnes} personnes).

Comptes (mot de passe : admin pour admin, sinon <identifiant>-demonstration) :
  admin                 administrateur
  ${c.chefProgramme.padEnd(21)} chef de projet du programme
  ${c.costManager.padEnd(21)} cost manager (administrateur)
  ${c.chefsBl.join(', ')}  chefs des baselines (groupes A, B, C)

Projets : programme HORIZON, sous-projets PILOTAGE, BL1 à BL5 (BL1 et BL2 closes)
Bilans : ${resume.arretes.length}, du ${resume.arretes[0]} au ${resume.arretes.at(-1)}

Lancer : npm run dev:demo:programme
Adresse : http://localhost:5173`;
}
