import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rapportContraste, texteSur, THEMES } from '@planersource/engine';
import {
  choisirLogo,
  messageRefusContraste,
  messagesContraste,
  poserCouleurs,
  variablesCouleurs,
} from '../src/couleurs.js';

/*
 * Lot param-2 (D-378) : couleurs par zone côté web (SPEC §8 « Paramètres (param, D-374) » points 3 et 6), CLR-11 à
 * CLR-14. Valeurs des thèmes recopiées de D-374 (4) ; texte calculé blanc #FFFFFF ou quasi noir #111827.
 */
const BLEU_NUIT = {
  barre_laterale: '#1E293B',
  barre_active: '#334155',
  bandeau_titre: '#1E293B',
  accent: '#1D4ED8',
  barres_gantt: '#1E40AF',
  lignes_groupe: '#EFF6FF',
};
const PLANERSOURCE = {
  barre_laterale: '#FFFFFF',
  barre_active: '#E5E7EB',
  bandeau_titre: '#FFFFFF',
  accent: '#1D4ED8',
  barres_gantt: '#1D4ED8',
  lignes_groupe: '#FFFFFF',
};

/** Racine factice : mémorise les variables posées et retirées. */
function racine() {
  const posees = new Map<string, string>();
  return {
    posees,
    style: {
      setProperty: (nom: string, valeur: string) => void posees.set(nom, valeur),
      removeProperty: (nom: string) => void posees.delete(nom),
    },
  };
}

describe('Couleurs côté web (CLR-11 à CLR-14)', () => {
  it('CLR-11 : couleurs null : aucune variable posée ; un thème posé puis le défaut retire toutes les variables', () => {
    expect(variablesCouleurs(null)).toEqual({});
    const r = racine();
    poserCouleurs(null, r);
    expect(r.posees.size).toBe(0);
    poserCouleurs(BLEU_NUIT, r);
    expect(r.posees.size).toBeGreaterThan(0);
    poserCouleurs(null, r);
    expect(r.posees.size).toBe(0);
  });

  it('CLR-12-r1 : variables des zones : couleurs, textes calculés, survol de l’accent, fond d’activité à 20 %', () => {
    expect(variablesCouleurs(BLEU_NUIT)).toEqual({
      '--color-barre-laterale': '#1E293B',
      '--color-texte-barre-laterale': '#FFFFFF',
      '--color-barre-active': '#334155',
      '--color-texte-barre-active': '#FFFFFF',
      '--color-bandeau-titre': '#1E293B',
      '--color-texte-bandeau-titre': '#FFFFFF',
      '--color-accent': '#1D4ED8',
      '--color-texte-accent': '#FFFFFF',
      '--color-accent-hover': 'color-mix(in srgb, #1D4ED8 85%, black)',
      '--color-accent-bg': 'color-mix(in srgb, #1D4ED8 6%, white)',
      '--color-barre-gantt': '#1E40AF',
      '--color-barre-gantt-fond': 'color-mix(in srgb, #1E40AF 20%, white)',
      '--color-ligne-groupe': '#EFF6FF',
    });
    // Zone claire : texte quasi noir, survol de l'accent éclairci (le contraste du texte est gardé).
    const clair = variablesCouleurs({ ...BLEU_NUIT, barre_laterale: '#FFFFFF', accent: '#9CA3AF' });
    expect(clair['--color-texte-barre-laterale']).toBe('#111827');
    expect(clair['--color-texte-accent']).toBe('#111827');
    expect(clair['--color-accent-hover']).toBe('color-mix(in srgb, #9CA3AF 85%, white)');
    // Posées sur la racine, une valeur par variable.
    const r = racine();
    poserCouleurs(BLEU_NUIT, r);
    expect(Object.fromEntries(r.posees)).toEqual(variablesCouleurs(BLEU_NUIT));
  });

  it('CLR-13 : variante de logo : texte calculé blanc sur la zone a → sombre ; sinon claire ; sans sombre : la claire', () => {
    const defauts = { clair: '/defaut-clair.png', sombre: '/defaut-sombre.png' };
    const perso = {
      clair: '/api/parametres/logo/clair?v=1',
      sombre: '/api/parametres/logo/sombre?v=2',
    };
    const sansSombre = { clair: perso.clair, sombre: null };
    expect(choisirLogo({ logo: perso, couleurs: BLEU_NUIT }, defauts)).toBe(perso.sombre);
    expect(choisirLogo({ logo: perso, couleurs: PLANERSOURCE }, defauts)).toBe(perso.clair);
    expect(choisirLogo({ logo: perso, couleurs: null }, defauts)).toBe(perso.clair);
    expect(choisirLogo({ logo: sansSombre, couleurs: BLEU_NUIT }, defauts)).toBe(perso.clair);
    // Logo PlanerSource par défaut : ses deux variantes.
    const aucun = { clair: null, sombre: null };
    expect(choisirLogo({ logo: aucun, couleurs: BLEU_NUIT }, defauts)).toBe(defauts.sombre);
    expect(choisirLogo({ logo: aucun, couleurs: null }, defauts)).toBe(defauts.clair);
  });

  it('CLR-14 : messages de contraste en clair, un par règle violée, rapport tronqué à une décimale', () => {
    expect(messagesContraste(BLEU_NUIT)).toEqual([]);
    expect(messagesContraste({ ...PLANERSOURCE, barre_laterale: '#7B7B7B' })).toEqual([
      'Le texte de la barre latérale manque de contraste (4,2:1, 4,5:1 requis).',
    ]);
    expect(messagesContraste({ ...PLANERSOURCE, barre_active: '#7B7B7B' })).toEqual([
      'Le texte de l’élément actif de la barre latérale manque de contraste (4,2:1, 4,5:1 requis).',
    ]);
    expect(messagesContraste({ ...PLANERSOURCE, bandeau_titre: '#7B7B7B' })).toEqual([
      'Le texte du bandeau de titre manque de contraste (4,2:1, 4,5:1 requis).',
    ]);
    // Un accent gris moyen viole deux règles : le texte des boutons, puis l'accent sur le blanc.
    expect(messagesContraste({ ...PLANERSOURCE, accent: '#7B7B7B' })).toEqual([
      'Le texte des boutons principaux manque de contraste (4,2:1, 4,5:1 requis).',
      'L’accent manque de contraste sur le blanc (4,2:1, 4,5:1 requis).',
    ]);
    expect(messagesContraste({ ...PLANERSOURCE, accent: '#9CA3AF' })).toEqual([
      'L’accent manque de contraste sur le blanc (2,5:1, 4,5:1 requis).',
    ]);
    // Un fond de ligne de groupe foncé : l'accent bleu et les barres (même bleu) y manquent de contraste.
    expect(messagesContraste({ ...PLANERSOURCE, lignes_groupe: '#1E293B' })).toEqual([
      'L’accent manque de contraste sur les lignes de groupe (2,1:1, 4,5:1 requis).',
      'Les barres du Gantt manquent de contraste sur les lignes de groupe (2,1:1, 3:1 requis).',
    ]);
    expect(messagesContraste({ ...PLANERSOURCE, barres_gantt: '#D1D5DB' })).toEqual([
      'Les barres du Gantt manquent de contraste sur le blanc (1,4:1, 3:1 requis).',
    ]);
    // Une ligne par règle, dans l'ordre texte, accent, barres.
    expect(
      messagesContraste({
        ...PLANERSOURCE,
        barre_laterale: '#7B7B7B',
        accent: '#9CA3AF',
        barres_gantt: '#D1D5DB',
      }),
    ).toHaveLength(3);
    // Troncature : 4,48 ne s'affiche jamais « 4,5 » devant un seuil de 4,5.
    expect(messagesContraste({ ...PLANERSOURCE, barre_laterale: '#777777' })).toEqual([
      'Le texte de la barre latérale manque de contraste (4,4:1, 4,5:1 requis).',
    ]);
  });

  it('CLR-15 : survol de l’accent : le texte calculé garde au moins 4,5:1 sur la couleur de survol', () => {
    const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0').toUpperCase();
    /** Mélange sRGB indépendant de l'implémentation : 85 % de la couleur, 15 % de la cible. */
    const melanger = (couleur: string, cible: 'black' | 'white') => {
      const c = [1, 3, 5].map((i) => parseInt(couleur.slice(i, i + 2), 16));
      const k = cible === 'black' ? 0 : 255;
      return `#${c.map((v) => hex(0.85 * v + 0.15 * k)).join('')}`;
    };
    const accents = [...THEMES.map((t) => t.couleurs.accent), '#767676', '#4B5563', '#15803D'];
    for (const accent of accents) {
      const v = variablesCouleurs({ ...PLANERSOURCE, accent });
      const m = /^color-mix\(in srgb, (#[0-9A-F]{6}) 85%, (black|white)\)$/.exec(
        v['--color-accent-hover'] ?? '',
      );
      expect(m, accent).not.toBeNull();
      expect(m![1]).toBe(accent);
      const texte = v['--color-texte-accent']!;
      // Texte blanc : survol mélangé au noir ; texte sombre : au blanc.
      expect(m![2]).toBe(texte === '#FFFFFF' ? 'black' : 'white');
      expect(texte).toBe(texteSur(accent));
      const survol = melanger(accent, m![2] as 'black' | 'white');
      expect(rapportContraste(texte, survol), `${accent} au survol`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('CLR-16 : refus de contraste du serveur : le message nomme la zone fautive', () => {
    expect(messageRefusContraste('contraste_texte', 'barre_laterale')).toBe(
      'Contraste insuffisant : le texte de la barre latérale.',
    );
    expect(messageRefusContraste('contraste_texte', 'barre_active')).toBe(
      'Contraste insuffisant : le texte de l’élément actif de la barre latérale.',
    );
    expect(messageRefusContraste('contraste_texte', 'bandeau_titre')).toBe(
      'Contraste insuffisant : le texte du bandeau de titre.',
    );
    expect(messageRefusContraste('contraste_texte', 'accent')).toBe(
      'Contraste insuffisant : le texte des boutons principaux.',
    );
    expect(messageRefusContraste('contraste_accent', 'accent')).toBe(
      'Contraste insuffisant : l’accent.',
    );
    expect(messageRefusContraste('contraste_barres', 'barres_gantt')).toBe(
      'Contraste insuffisant : les barres du Gantt.',
    );
    // Code ou zone absents : message sans zone.
    expect(messageRefusContraste('contraste_texte', undefined)).toBe('Contraste insuffisant.');
  });

  it('CLR-17-r1 : sans couleurs choisies, accent-bg et les classes accent-bg restent ceux d’origine', () => {
    const css = readFileSync(join(__dirname, '../src/index.css'), 'utf8');
    expect(css).toContain('--color-accent-bg: #dbeafe;');
    expect(variablesCouleurs(null)['--color-accent-bg']).toBeUndefined();
    const r = racine();
    poserCouleurs(BLEU_NUIT, r);
    expect(r.posees.has('--color-accent-bg')).toBe(true);
    poserCouleurs(null, r);
    expect(r.posees.has('--color-accent-bg')).toBe(false);
    // Inventaire des classes `…accent-bg…` du web (relevé de l'origine, avant D-380) : aucune n'est ajoutée ni changée.
    const inventaire: string[] = [];
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) parcourir(chemin);
        else if (/\.(tsx?|css)$/.test(nom) && nom !== 'index.css' && nom !== 'couleurs.ts') {
          for (const m of readFileSync(chemin, 'utf8').matchAll(
            /[\w:[\]()=-]*accent-bg[\w/%-]*/g,
          )) {
            inventaire.push(`${chemin.split('/src/')[1]} ${m[0]}`);
          }
        }
      }
    };
    parcourir(join(__dirname, '../src'));
    expect(inventaire.sort()).toEqual([
      'components/Table.tsx data-[deplacee]:bg-accent-bg',
      'components/Table.tsx data-[deplacee]:hover:bg-accent-bg',
      'components/Table.tsx group-data-[sans-ressource=true]:group-data-[deplacee]:bg-accent-bg',
      'components/Table.tsx group-data-[sans-ressource=true]:group-data-[insertion=dans]:bg-accent-bg',
      'components/Table.tsx td]:bg-accent-bg',
      'gantt/DispositionGantt.tsx active:bg-accent-bg',
      'gantt/DispositionGantt.tsx data-[highlighted]:bg-accent-bg',
      'gantt/DispositionGantt.tsx data-[highlighted]:bg-accent-bg',
      'gantt/DispositionGantt.tsx focus-visible:bg-accent-bg',
      'gantt/DispositionGantt.tsx hover:bg-accent-bg',
      'gantt/GanttSvg.tsx fill-accent-bg',
      'gantt/GanttSvg.tsx fill-accent-bg',
      'gantt/largeurs.ts group-data-[deplacee]:bg-accent-bg',
      'projets/OrdreProjets.tsx data-[insertion]:bg-accent-bg',
      'screens/GrilleAbsences.tsx hover:bg-accent-bg',
      'screens/pilotage/MenuColonnesPilotage.tsx data-[highlighted]:bg-accent-bg',
      'screens/projet/GanttProjet.tsx data-[highlighted]:bg-accent-bg',
    ]);
  });

  it('CLR-19 : message d’un accent trop proche du fond de survol', () => {
    expect(messagesContraste({ ...PLANERSOURCE, accent: '#767676' })).toEqual([
      'L’accent manque de contraste sur les fonds de survol (4,2:1, 4,5:1 requis).',
    ]);
  });
});
