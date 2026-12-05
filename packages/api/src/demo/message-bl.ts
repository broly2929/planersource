import { NOM_BASE_DEMO_BL } from './base.js';

/** Message affiché à la fin de `npm run demo:bl` (D-368 : « Bilans » et non « Arrêtés »). */
export function messageDemoBl(jour: string, resume: { arretes: string[] }): string {
  return `Base ${NOM_BASE_DEMO_BL} prête (jour J : ${jour}).

Comptes (mot de passe : admin pour admin, sinon <identifiant>-demonstration) :
  admin   administrateur
  chef1   chef de projet (BL1, BL3)
  chef2   chef de projet (BL2)
  leader  leader métier
  sys1 à sys3, log1 à log4, val1 à val3  ressources (équipes Système, Logiciel, Validation)

Projets : BL1, BL2, BL3
Bilans : ${resume.arretes.join(', ')}

Lancer : npm run dev:demo:bl
Adresse : http://localhost:5173`;
}
