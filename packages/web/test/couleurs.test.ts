import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fondAccent, fondsCentre, rapportContraste, texteSur, THEMES } from '@planersource/engine';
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

  it('CLR-17-r2 : sans couleurs choisies, accent-bg et les classes accent-bg restent ceux d’origine', () => {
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
      // CLR-17-r2 (D-437) : entrée surlignée du menu du titre de la fiche d'un projet.
      'projets/SelecteurProjet.tsx data-[highlighted]:bg-accent-bg',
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

/*
 * Lot param-4 (D-388) : teinte du centre côté web (SPEC §8 point 6), CLR-26 à CLR-28. Valeurs de D-387 (3) et D-388 (1).
 */
const TEINTE = '#DBEAFE';
const FONDS_TEINTES = [
  '--color-fond',
  '--color-surface',
  '--color-surface-alt',
  '--color-surface-entete',
];

describe('Teinte du centre côté web (CLR-26 à CLR-28)', () => {
  it('CLR-26 : variables des fonds en color-mix (20, 50, 50, 100 %) ; sans teinte, aucune des quatre ; retrait', () => {
    expect(variablesCouleurs({ ...BLEU_NUIT, teinte_centre: TEINTE })).toMatchObject({
      '--color-surface': `color-mix(in srgb, ${TEINTE} 20%, white)`,
      '--color-fond': `color-mix(in srgb, ${TEINTE} 50%, white)`,
      '--color-surface-alt': `color-mix(in srgb, ${TEINTE} 50%, white)`,
      '--color-surface-entete': `color-mix(in srgb, ${TEINTE} 100%, white)`,
    });
    const sans = variablesCouleurs(BLEU_NUIT);
    for (const nom of FONDS_TEINTES) expect(Object.keys(sans)).not.toContain(nom);
    expect(variablesCouleurs(null)).toEqual({});
    const r = racine();
    poserCouleurs({ ...BLEU_NUIT, teinte_centre: TEINTE }, r);
    for (const nom of FONDS_TEINTES) expect(r.posees.has(nom), nom).toBe(true);
    poserCouleurs(null, r);
    expect(r.posees.size).toBe(0);
  });

  it('CLR-27 : messages de contraste par rôle et refus du serveur', () => {
    expect(messagesContraste({ ...PLANERSOURCE, teinte_centre: '#DADADA' })).toEqual([]);
    expect(messagesContraste({ ...PLANERSOURCE, teinte_centre: '#D9D9D9' })).toEqual([
      'La teinte du centre rend le texte discret peu lisible sur les en-têtes de tableaux (4,4:1, 4,5:1 requis).',
    ]);
    expect(messagesContraste({ ...PLANERSOURCE, teinte_centre: '#808080' })[0]).toMatch(
      /^La teinte du centre rend le texte d’aide peu lisible sur le fond de page \(\d,\d:1, 4,5:1 requis\)\.$/,
    );
    expect(messageRefusContraste('contraste_centre', 'teinte_centre')).toBe(
      'Contraste insuffisant : la teinte du centre.',
    );
  });

  it('CLR-28 : index.css : fonds sans teinte inchangés, `texte-discret` et `flag` foncés, 4,5:1 au moins sur leurs fonds', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/index.css'), 'utf8');
    const clair = css.slice(0, css.search(/\[data-mode=['"]sombre['"]\]\s*\{/));
    const v = (nom: string) => new RegExp(`${nom}:\\s*(#[0-9a-f]{6});`, 'i').exec(clair)![1]!;
    expect([
      v('--color-fond'),
      v('--color-surface'),
      v('--color-surface-alt'),
      v('--color-surface-entete'),
    ]).toEqual(['#f9fafb', '#ffffff', '#f9fafb', '#f3f4f6']);
    expect(clair).not.toMatch(/--color-(fond|surface)[a-z-]*:\s*color-mix/);
    expect(v('--color-texte-discret')).toBe('#5b606c');
    expect(v('--color-flag')).toBe('#ac1036');
    for (const fond of [
      '--color-surface',
      '--color-fond',
      '--color-surface-entete',
      '--color-flag-bg',
    ]) {
      expect(
        rapportContraste(v('--color-flag'), v(fond)),
        `flag sur ${fond}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    for (const fond of ['--color-surface', '--color-fond', '--color-surface-entete']) {
      expect(
        rapportContraste(v('--color-texte-discret'), v(fond)),
        `texte discret sur ${fond}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('CLR-29-r1 : sélection et survol : écarts de luminance consignés dans D-388 (3) ; liseré d’accent (épaisseur `--trait-selection`, D-409) sur la ligne déplacée, la cible « dans » et la poignée du Gantt', () => {
    const lum = (h: string): number => {
      const c = (i: number): number => {
        const v = parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * c(0) + 0.7152 * c(1) + 0.0722 * c(2);
    };
    const ecart = (teinte: string, d: string, role: 'fond' | 'surface' | 'surface-entete') => {
      const f = fondsCentre(teinte);
      return Math.round((lum(f[role]) - lum(fondAccent(d))) * 1000) / 1000;
    };
    // Valeurs relevées dans D-388 (3), au millième : « Bleu nuit » et « Vert » confondent accent-bg et fond.
    expect(ecart('#DBEAFE', '#1D4ED8', 'fond')).toBe(0);
    expect(ecart('#DBEAFE', '#1D4ED8', 'surface')).toBe(0.057);
    expect(ecart('#DBEAFE', '#1D4ED8', 'surface-entete')).toBe(-0.094);
    expect(ecart('#D5F5E0', '#15803D', 'fond')).toBe(0.005);
    expect(ecart('#D5F5E0', '#15803D', 'surface')).toBe(0.052);
    expect(ecart('#DADADA', '#1D4ED8', 'fond')).toBe(-0.058);
    // Correction : liseré d'accent (le fond seul ne suffit pas sous une teinte).
    const SRC = join(import.meta.dirname, '../src');
    const table = readFileSync(join(SRC, 'components/Table.tsx'), 'utf8');
    expect(table).toContain(
      'data-[deplacee]:[&>td:not(.sticky)]:shadow-[inset_0_var(--trait-selection)_0_0_var(--color-accent)',
    );
    expect(table).toContain(
      'data-[insertion=dans]:[&>td:not(.sticky)]:shadow-[inset_0_var(--trait-selection)_0_0_var(--color-accent)',
    );
    const poignee = readFileSync(join(SRC, 'gantt/DispositionGantt.tsx'), 'utf8');
    expect(poignee).toContain('hover:border-accent');
    expect(poignee).toContain('focus-visible:border-accent');
  });
});

/*
 * Lot selection-teinte (D-409) : fond de sélection et de survol sous une teinte, côté web (CLR-35, CLR-36). Valeurs
 * recopiées de D-409 (2).
 */
const VERT_ZONES = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};
describe('Sélection et survol sous une teinte, côté web (CLR-35, CLR-36)', () => {
  it('CLR-35 : variables de sélection, de survol et d’épaisseur ; sans teinte inchangé ; posées puis retirées ; rien en sombre', () => {
    const bleu = variablesCouleurs({ ...BLEU_NUIT, teinte_centre: '#DBEAFE' });
    expect(bleu['--color-accent-bg']).toBe('#D9E3FA');
    expect(Object.keys(bleu)).not.toContain('--color-survol');
    expect(Object.keys(bleu)).not.toContain('--trait-selection');
    const vert = variablesCouleurs({ ...VERT_ZONES, teinte_centre: '#D5F5E0' });
    expect(vert['--color-accent-bg']).toBe('#E9F6EE');
    expect(vert['--trait-selection']).toBe('2px');
    expect(Object.keys(vert)).not.toContain('--color-survol');
    const pale = variablesCouleurs({ ...PLANERSOURCE, teinte_centre: '#FEFEFE' });
    expect(pale['--color-accent-bg']).toBe('#E2E8FA');
    expect(pale['--color-survol']).toBe('#F8FAFE');
    // Sans teinte : comme avant D-409.
    for (const z of [BLEU_NUIT, VERT_ZONES]) {
      const v = variablesCouleurs(z);
      expect(v['--color-accent-bg']).toBe(`color-mix(in srgb, ${z.accent} 6%, white)`);
      expect(Object.keys(v)).not.toContain('--color-survol');
      expect(Object.keys(v)).not.toContain('--trait-selection');
    }
    const r = racine();
    poserCouleurs({ ...VERT_ZONES, teinte_centre: '#D5F5E0' }, r);
    expect(r.posees.get('--color-accent-bg')).toBe('#E9F6EE');
    expect(r.posees.get('--trait-selection')).toBe('2px');
    poserCouleurs({ ...PLANERSOURCE, teinte_centre: '#FEFEFE' }, r);
    expect(r.posees.get('--color-survol')).toBe('#F8FAFE');
    expect(r.posees.has('--trait-selection')).toBe(false);
    poserCouleurs({ ...VERT_ZONES, teinte_centre: '#D5F5E0' }, r, 'sombre');
    expect(r.posees.size).toBe(0);
    poserCouleurs({ ...PLANERSOURCE, teinte_centre: '#FEFEFE' }, r);
    poserCouleurs(null, r);
    expect(r.posees.size).toBe(0);
  });

  it('CLR-36 : index.css : survol et épaisseur par défaut ; survol des lignes en `survol`, liseré en `var(--trait-selection)`', () => {
    const SRC = join(import.meta.dirname, '../src');
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    expect(css).toMatch(/--color-survol:\s*var\(--color-surface-alt\);/);
    expect(css).toMatch(/--trait-selection:\s*1px;/);
    const lire = (f: string) => readFileSync(join(SRC, f), 'utf8');
    expect(lire('components/Table.tsx')).toContain('hover:bg-survol');
    expect(lire('components/Table.tsx')).not.toContain('hover:bg-surface-alt');
    expect(lire('components/Table.tsx')).not.toContain('inset_0_1px_0_0');
    expect(lire('gantt/largeurs.ts')).toContain('group-hover:bg-survol');
    expect(lire('screens/pilotage/OngletEcarts.tsx')).not.toContain('hover:bg-surface-alt');
    expect(lire('screens/MesTaches.tsx')).not.toContain('hover:bg-surface-alt');
  });
});

describe('Valeurs de couleur contrôlées avant pose (SEC-103, SEC-106, D-406)', () => {
  const MAUVAISES = ['red', '#FFF', '#GGGGGG', 'url(x)', '#1D4ED8; background:url(//x)', ''];

  it('CLR-32-r1 : valeur non #RRGGBB : aucune variable émise pour la zone, dérivées comprises ; valides inchangées', () => {
    const base = Object.keys(variablesCouleurs(BLEU_NUIT));
    for (const m of MAUVAISES) {
      for (const zone of Object.keys(BLEU_NUIT)) {
        const v = variablesCouleurs({ ...BLEU_NUIT, [zone]: m });
        expect(Object.values(v).join('|'), `${zone}=${m}`).not.toMatch(/url\(|red|;|GGG|#FFF[^F]/);
        for (const val of Object.values(v)) expect(val.length, `${zone}=${m}`).toBeGreaterThan(0);
      }
      // Teinte du centre invalide : aucun des quatre fonds dérivés.
      const t = variablesCouleurs({ ...BLEU_NUIT, teinte_centre: m });
      expect(Object.keys(t), `teinte=${m}`).toEqual(base);
    }
    // Valeurs valides : rendu inchangé, y compris color-mix ; sous une teinte, `accent-bg` est le fond de sélection
    // du moteur (CLR-32-r1, D-409 (2) ; avant : `color-mix(in srgb, #1D4ED8 6%, white)`).
    const v = variablesCouleurs({ ...BLEU_NUIT, teinte_centre: '#DBEAFE' });
    expect(v['--color-accent-bg']).toBe('#D9E3FA');
    expect(variablesCouleurs(BLEU_NUIT)['--color-accent-bg']).toBe(
      'color-mix(in srgb, #1D4ED8 6%, white)',
    );
    expect(v['--color-barre-gantt-fond']).toBe('color-mix(in srgb, #1E40AF 20%, white)');
    expect(Object.values(v).some((x) => x.includes('#DBEAFE'))).toBe(true);
  });

  it('CLR-33 : poserCouleurs ignore toute valeur invalide, sans exception', () => {
    const r = racine();
    const sale = { ...BLEU_NUIT, accent: 'url(//x)', barres_gantt: '#12', teinte_centre: 'red' };
    expect(() => poserCouleurs(sale, r)).not.toThrow();
    const motif =
      /^(#[0-9A-Fa-f]{6}|color-mix\(in srgb, #[0-9A-Fa-f]{6} \d+(\.\d+)?%, (white|black)\))$/;
    for (const [nom, valeur] of r.posees) expect(valeur, nom).toMatch(motif);
    expect([...r.posees.values()].join('|')).not.toMatch(/url|red|#12\b/);
  });
});
