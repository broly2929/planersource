import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { messageRefusSuppression } from '../src/components/Confirmation.js';
import { projetsDestination } from '../src/projets/projetsOuverts.js';
import {
  messageErreur,
  texteRefusDeplacement,
  texteRefusGeste,
} from '../src/screens/projet/commun.js';

/** SPEC §6 « Déplacer vers un autre projet (deplacer-projet, D-503) », point 9. */

const projet = (id: number, code: string, champs: Record<string, unknown> = {}) => ({
  id,
  code,
  nom: `Projet ${code}`,
  parent_id: null as number | null,
  clos: false,
  peut_ecrire: true,
  ...champs,
});

describe('déplacer vers un autre projet, écran (D-503)', () => {
  const projets = [
    projet(1, 'M'),
    projet(2, 'Z'),
    projet(3, 'A'),
    projet(4, 'B', { peut_ecrire: false }),
    projet(5, 'C', { clos: true }),
    projet(6, 'D', { parent_id: 5 }),
    projet(7, 'E', { parent_id: 4 }),
  ];
  const modeles = [projet(8, 'MOD')];

  it('DPW-1 : projet courant, puis projets où l’on écrit, ouverts, par code', () => {
    expect(projetsDestination(1, projets, modeles)).toEqual([
      { value: '1', label: 'M — Projet M' },
      { value: '3', label: 'A — Projet A' },
      { value: '7', label: 'E — Projet E' },
      { value: '2', label: 'Z — Projet Z' },
    ]);
    expect(projetsDestination(5, projets, modeles)).toEqual([
      { value: '5', label: 'C — Projet C' },
    ]);
    expect(projetsDestination(6, projets, modeles)).toEqual([
      { value: '6', label: 'D — Projet D' },
    ]);
    expect(projetsDestination(8, projets, modeles)).toEqual([
      { value: '8', label: 'MOD — Projet MOD' },
    ]);
  });

  it('DPW-2 : textes des refus', () => {
    const texte = (statut: number, code?: string) =>
      texteRefusDeplacement(new ApiError(statut, undefined, code));
    expect(texte(422, 'projet_modele')).toBe(
      'Un modèle ne peut ni donner ni recevoir d’activité d’un autre projet.',
    );
    expect(texte(422, 'projet_clos')).toBe('L’un des deux projets, ou un projet parent, est clos.');
    expect(texte(422, 'borne_coupee')).toBe(
      'Une activité étalée et ses bornes « Après » et « Avant » doivent rester dans le même projet.',
    );
    expect(texte(409)).toBe('Cet élément a été déplacé entre-temps : rechargez la page.');
  });

  it('DPW-3 : élément déplacé pendant une autre écriture', () => {
    const TEXTE = 'Cet élément a été déplacé entre-temps : rechargez la page.';
    const parti = new ApiError(409, 'Élément déplacé entre-temps');
    expect(messageErreur(parti)).toBe(TEXTE);
    expect(messageErreur(parti, 'Autre conflit', 'element')).toBe(TEXTE);
    expect(texteRefusGeste(parti)).toBe(TEXTE);
    expect(messageErreur(new ApiError(409, 'Déjà existant'))).toBe('Cet élément existe déjà.');
  });

  it('DPW-4 : élément déplacé pendant une suppression', () => {
    expect(messageRefusSuppression(new ApiError(409, 'Élément déplacé entre-temps'))).toBe(
      'Cet élément a été déplacé entre-temps : rechargez la page.',
    );
    expect(messageRefusSuppression(new ApiError(409, 'L’activité a des enfants'))).toBe(
      'Suppression refusée : cet élément est encore utilisé.',
    );
  });
});
