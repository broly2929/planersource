import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { poserCouleurs, choisirLogo, couleursAppliquees } from '../src/couleurs.js';
import { CHOIX_MODE, CLE_MODE, OPTIONS_MODE, ecrireChoix, lireChoix } from '../src/mode.js';
import { trouverCouleursBrutes } from './garde-couleurs.js';

/*
 * Lot param-3 (D-382) : mode clair et mode sombre (SPEC §8 « Paramètres (param, D-374) » point 7), SMB-1 à SMB-4 et
 * SMB-6 à SMB-10. Palette recopiée de D-377 (3) : valeur claire = rendu actuel (relevé des jetons de index.css avant
 * la migration), valeur sombre = D-377.
 */
const RACINE = join(import.meta.dirname, '../../..');
const SRC = join(import.meta.dirname, '../src');
const css = readFileSync(join(SRC, 'index.css'), 'utf8');

// [rôle, valeur claire, valeur sombre] : les 37 rôles de D-377 (3).
const ROLES: [string, string, string][] = [
  ['fond', '#f9fafb', '#0f1115'],
  ['surface', '#ffffff', '#171a21'],
  ['surface-alt', '#f9fafb', '#1c2028'],
  ['surface-entete', '#f3f4f6', '#222731'],
  ['fond-sans-ressource', '#eef0f3', '#292f3a'],
  ['surface-forte', '#e5e7eb', '#2d333f'],
  ['bordure', '#e5e7eb', '#343a46'],
  ['bordure-champ', '#d1d5db', '#4a5263'],
  ['bordure-forte', '#9ca3af', '#6b7385'],
  ['texte', '#111827', '#f3f4f6'],
  ['texte-fort', '#1f2937', '#e5e7eb'],
  ['texte-second', '#374151', '#d1d5db'],
  ['texte-aide', '#4b5563', '#b4bac5'],
  ['texte-discret', '#5b606c', '#9aa1ae'],
  ['texte-desactive', '#9ca3af', '#7a8290'],
  ['texte-inverse', '#ffffff', '#0b1220'],
  ['accent', '#1d4ed8', '#60a5fa'],
  ['accent-hover', '#1e40af', '#93c5fd'],
  ['accent-bg', '#dbeafe', '#1e3a5f'],
  ['success', '#15803d', '#4ade80'],
  ['success-bg', '#f0fdf4', '#052e16'],
  ['warning', '#a16207', '#facc15'],
  ['warning-bg', '#fefce8', '#3a2e05'],
  ['danger', '#b91c1c', '#f87171'],
  ['danger-bg', '#fef2f2', '#381012'],
  ['info', '#0369a1', '#38bdf8'],
  ['info-bg', '#f0f9ff', '#082f49'],
  ['avenir-bg', '#eef2ff', '#1e1b4b'],
  ['flag', '#ac1036', '#fb7185'],
  ['flag-bg', '#ffe4e6', '#43111d'],
  ['gantt-parent', '#374151', '#c3cad5'],
  ['gantt-sous-projet', '#6b7280', '#8b93a1'],
  ['gantt-jalon', '#1f2937', '#e5e7eb'],
  ['gantt-lien', '#4b5563', '#9ca3af'],
  ['gantt-close-fond', '#e5e7eb', '#3a404c'],
  ['gantt-close-trait', '#6b7280', '#8b93a1'],
  ['gantt-absence', '#d1d5db', '#3d4452'],
];
const ZONES = [
  'barre-laterale',
  'texte-barre-laterale',
  'barre-active',
  'texte-barre-active',
  'bandeau-titre',
  'texte-bandeau-titre',
  'texte-accent',
  'barre-gantt',
  'barre-gantt-fond',
  'ligne-groupe',
];

const nomVariable = (role: string): string =>
  role === 'fond-sans-ressource' ? '--fond-sans-ressource' : `--color-${role}`;
const valeurDans = (bloc: string, nom: string): string | undefined =>
  new RegExp(`${nom}:\\s*([^;]+);`).exec(bloc)?.[1]?.trim().toLowerCase();
const blocSombre = (): string => {
  const debut = css.search(/\[data-mode=['"]sombre['"]\]\s*\{/);
  return debut < 0 ? '' : css.slice(debut, css.indexOf('\n}', debut));
};
const blocClair = (): string => css.slice(0, css.search(/\[data-mode=['"]sombre['"]\]\s*\{/));

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(tsx?|css|html)$/.test(f) ? [p] : [];
  });
}

describe('mode sombre, palette (SMB-1)', () => {
  it('SMB-1-r1 : 37 rôles, valeur claire = rendu actuel (sauf `texte-discret` #5B606C, D-387, et `flag` #AC1036, D-388), valeur sombre = D-377 ; zones reprises ; ni gris ni blanc bruts', () => {
    expect(ROLES).toHaveLength(37);
    const clair = blocClair();
    const sombre = blocSombre();
    expect(sombre, 'bloc [data-mode="sombre"]').not.toBe('');
    for (const [role, c, s] of ROLES) {
      expect(valeurDans(clair, nomVariable(role)), `${role} clair`).toBe(c);
      expect(valeurDans(sombre, nomVariable(role)), `${role} sombre`).toBe(s);
    }
    for (const z of ZONES) {
      expect(valeurDans(sombre, `--color-${z}`), `zone ${z} reprise en sombre`).toBeDefined();
    }
    expect(css).not.toMatch(/--color-gray-/);
    expect(css).not.toMatch(/--color-white\b/);
  });
});

describe('mode sombre, garde-fou (SMB-2, SMB-3)', () => {
  it('SMB-2 : aucune couleur brute dans packages/web/src hors index.css', () => {
    const fautes: string[] = [];
    for (const f of fichiers(SRC)) {
      if (f === join(SRC, 'index.css')) continue;
      for (const t of trouverCouleursBrutes(readFileSync(f, 'utf8'))) {
        fautes.push(`${relative(SRC, f)}:${t.ligne} ${t.nom} « ${t.texte} »`);
      }
    }
    expect(fautes.slice(0, 15), `${fautes.length} couleurs brutes`).toEqual([]);
  });

  it('SMB-3 : le détecteur refuse chaque forme fautive et accepte les formes permises', () => {
    const fautives = [
      'bg-gray-50',
      'hover:bg-gray-100',
      'text-white',
      'border-black',
      'fill-slate-300/50',
      'bg-red-500',
      'text-blue-700',
      'stroke-amber-600',
      'bg-[#fff]',
      'border-[rgb(1,2,3)]',
      'text-[oklch(0.5_0.1_20)]',
      "const c = '#abc123';",
      "fill: 'rgb(0 0 0 / 0.5)'",
      'bg-gray-900/40',
    ];
    for (const f of fautives) {
      expect(trouverCouleursBrutes(`<div className="${f}" />`).length, f).toBeGreaterThan(0);
    }
    const permises = [
      'bg-transparent',
      'text-current',
      'bg-surface',
      'text-texte-inverse',
      'border-bordure',
      'bg-(--fond-sans-ressource)',
      'bg-[var(--color-accent)]',
      'bg-accent/10',
      'fill-gantt-parent',
      'stroke-flag',
      'shadow-ui',
      'text-petit',
      'border-b',
      'outline-none',
    ];
    for (const p of permises) {
      expect(trouverCouleursBrutes(`<div className="${p}" />`), p).toEqual([]);
    }
  });
});

describe('mode sombre, choix (SMB-4)', () => {
  const stockage = (v: string | null) => ({ getItem: () => v, setItem: () => undefined });
  it('SMB-4-r2 : lecture protégée, « Couleurs de l’organisation » par défaut (D-393), anciennes valeurs « clair » et « systeme » lues comme organisation, écriture protégée', () => {
    expect(lireChoix(stockage(null))).toBe('organisation');
    expect(lireChoix(stockage('clair'))).toBe('organisation');
    expect(lireChoix(stockage('sombre'))).toBe('sombre');
    expect(lireChoix(stockage('systeme'))).toBe('organisation');
    expect(lireChoix(stockage('violet'))).toBe('organisation');
    expect(lireChoix(stockage(''))).toBe('organisation');
    const qui_leve = {
      getItem: () => {
        throw new Error('refusé');
      },
      setItem: () => undefined,
    };
    expect(lireChoix(qui_leve)).toBe('organisation');
    expect(lireChoix(undefined)).toBe('organisation');
    expect([...CHOIX_MODE]).toEqual(['origine', 'sombre', 'organisation']);
    const ecrit: string[] = [];
    ecrireChoix({ getItem: () => null, setItem: (c, v) => ecrit.push(`${c}=${v}`) }, 'sombre');
    expect(ecrit).toEqual([`${CLE_MODE}=sombre`]);
    expect(() =>
      ecrireChoix(
        {
          getItem: () => null,
          setItem: () => {
            throw new Error('quota');
          },
        },
        'origine',
      ),
    ).not.toThrow();
  });
});

describe('mode sombre, script de index.html (SMB-6)', () => {
  const html = readFileSync(join(import.meta.dirname, '../index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  const enLigne = scripts.find((s) => !/\bsrc=/.test(s[1]!));
  const module = scripts.find((s) => /type="module"/.test(s[1]!));

  function executer(choix: string | 'leve' | null, sombre: boolean): string | null {
    let attribut: string | null = null;
    const fenetre = {
      document: { documentElement: { setAttribute: (_: string, v: string) => (attribut = v) } },
      localStorage: {
        getItem: () => {
          if (choix === 'leve') throw new Error('refusé');
          return choix;
        },
      },
      matchMedia: () => ({ matches: sombre }),
    };
    runInNewContext(enLigne![2]!, { ...fenetre, window: fenetre });
    return attribut;
  }

  it('SMB-6-r1 : script court dans <head>, avant le module, qui pose data-mode', () => {
    expect(enLigne, 'script en ligne').toBeDefined();
    expect(module, 'script module').toBeDefined();
    const tete = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    expect(tete).toContain(enLigne![0]);
    expect(html.indexOf(enLigne![0])).toBeLessThan(html.indexOf(module![0]));
    expect(enLigne![2]).toContain(CLE_MODE);
    expect(enLigne![2]!.length).toBeLessThan(800);
    expect(executer('sombre', false)).toBe('sombre');
    expect(executer('sombre', true)).toBe('sombre');
    expect(executer('clair', true)).toBe('clair');
    expect(executer(null, true)).toBe('clair');
    expect(executer(null, false)).toBe('clair');
    expect(executer('systeme', true)).toBe('clair');
    expect(executer('violet', true)).toBe('clair');
    expect(executer('leve', true)).toBe('clair');
    expect(executer('leve', false)).toBe('clair');
    expect(enLigne![2]).not.toContain('matchMedia');
  });
});

describe('mode sombre, couleurs par zone, Playwright, logo, ombres (SMB-7 à SMB-10)', () => {
  const COULEURS = {
    barre_laterale: '#14532D',
    barre_active: '#166534',
    bandeau_titre: '#14532D',
    accent: '#15803D',
    barres_gantt: '#166534',
    lignes_groupe: '#F0FDF4',
  };
  function racine() {
    const v = new Map<string, string>();
    return {
      v,
      style: {
        setProperty: (n: string, x: string) => void v.set(n, x),
        removeProperty: (n: string) => void v.delete(n),
      },
    };
  }

  it('SMB-7 : zones posées en clair ; en sombre, aucune variable de zone posée, celles de la veille retirées', () => {
    const r = racine();
    poserCouleurs(COULEURS, r, 'clair');
    expect(r.v.get('--color-barre-laterale')).toBe('#14532D');
    expect(r.v.get('--color-accent')).toBe('#15803D');
    poserCouleurs(COULEURS, r, 'sombre');
    expect([...r.v.keys()]).toEqual([]);
    poserCouleurs(COULEURS, r, 'clair');
    expect(r.v.size).toBeGreaterThan(5);
    poserCouleurs(null, r, 'clair');
    expect(r.v.size).toBe(0);
  });

  it('SMB-11 : teinte du centre : posée en clair (quatre fonds), jamais en sombre ; celles de la veille retirées', () => {
    const avecTeinte = { ...COULEURS, teinte_centre: '#D5F5E0' };
    const fonds = [
      '--color-fond',
      '--color-surface',
      '--color-surface-alt',
      '--color-surface-entete',
    ];
    const r = racine();
    poserCouleurs(avecTeinte, r, 'clair');
    for (const nom of fonds) expect(r.v.get(nom), nom).toContain('#D5F5E0');
    poserCouleurs(avecTeinte, r, 'sombre');
    expect([...r.v.keys()]).toEqual([]);
    poserCouleurs(avecTeinte, r, 'clair');
    poserCouleurs(COULEURS, r, 'clair');
    for (const nom of fonds) expect(r.v.has(nom), `${nom} retirée`).toBe(false);
    // La palette sombre de index.css garde ses fonds (D-377), sans `color-mix` de teinte.
    const sombre = blocSombre();
    expect(valeurDans(sombre, '--color-fond')).toBe('#0f1115');
    expect(valeurDans(sombre, '--color-surface-entete')).toBe('#222731');
  });

  it('SMB-8 : Playwright fixé à colorScheme light', () => {
    const conf = readFileSync(join(RACINE, 'e2e/playwright.config.ts'), 'utf8');
    expect(conf).toMatch(/colorScheme:\s*'light'/);
  });

  it('SMB-9 : logo : sombre en mode sombre (claire sans variante sombre) ; mode clair inchangé', () => {
    const defauts = { clair: '/d-clair.png', sombre: '/d-sombre.png' };
    const perso = { clair: '/c.png', sombre: '/s.png' };
    const sansSombre = { clair: '/c.png', sombre: null };
    const aucun = { clair: null, sombre: null };
    expect(choisirLogo({ logo: perso, couleurs: null }, defauts, 'sombre')).toBe('/s.png');
    expect(choisirLogo({ logo: perso, couleurs: COULEURS }, defauts, 'sombre')).toBe('/s.png');
    expect(choisirLogo({ logo: sansSombre, couleurs: null }, defauts, 'sombre')).toBe('/c.png');
    expect(choisirLogo({ logo: aucun, couleurs: null }, defauts, 'sombre')).toBe('/d-sombre.png');
    expect(choisirLogo({ logo: perso, couleurs: null }, defauts, 'clair')).toBe('/c.png');
    expect(choisirLogo({ logo: aucun, couleurs: null }, defauts, 'clair')).toBe('/d-clair.png');
    expect(choisirLogo({ logo: aucun, couleurs: null }, defauts)).toBe('/d-clair.png');
  });

  it('SMB-10 : ombre et voile plus denses en sombre ; fond sans ressource sans multiply en sombre', () => {
    const sombre = blocSombre();
    const alpha = (bloc: string, nom: string): number =>
      Number(new RegExp(`${nom}:[^;]*?/\\s*([0-9.]+)\\)`).exec(bloc)?.[1] ?? NaN);
    expect(alpha(sombre, '--shadow-ui')).toBeGreaterThan(alpha(blocClair(), '--shadow-ui'));
    expect(valeurDans(sombre, '--color-voile')).toMatch(/60%/);
    expect(valeurDans(blocClair(), '--color-voile')).toMatch(/40%/);
    const gantt = readFileSync(join(SRC, 'gantt/GanttSvg.tsx'), 'utf8');
    expect(gantt).toContain('mix-blend-multiply');
    expect(gantt).toContain('[[data-mode=sombre]_&]:mix-blend-normal');
  });
});

/*
 * Lot param-5 (D-393) : trois choix d'affichage (SPEC §8 « Paramètres (param, D-374) » point 7, marque D-393),
 * SMB-12 à SMB-15. Valeurs du prompt du lot : `origine` = Clair, `sombre` = Sombre, `organisation` = Couleurs de
 * l'organisation ; toute autre valeur (ancienne `clair` comprise), absente ou illisible = `organisation`.
 */
describe('mode d’affichage à trois choix (SMB-12 à SMB-15)', () => {
  const stockage = (v: string | null) => ({ getItem: () => v, setItem: () => undefined });
  const leve = {
    getItem: () => {
      throw new Error('refusé');
    },
    setItem: () => undefined,
  };

  it('SMB-12 : lecture des trois valeurs, repli sur « organisation », écriture protégée', () => {
    expect(lireChoix(stockage('origine'))).toBe('origine');
    expect(lireChoix(stockage('sombre'))).toBe('sombre');
    expect(lireChoix(stockage('organisation'))).toBe('organisation');
    for (const v of ['clair', 'systeme', 'violet', '', null]) {
      expect(lireChoix(stockage(v)), String(v)).toBe('organisation');
    }
    expect(lireChoix(leve)).toBe('organisation');
    expect(lireChoix(undefined)).toBe('organisation');
    expect([...CHOIX_MODE]).toEqual(['origine', 'sombre', 'organisation']);
    const ecrit: string[] = [];
    ecrireChoix({ getItem: () => null, setItem: (c, v) => ecrit.push(`${c}=${v}`) }, 'origine');
    expect(ecrit).toEqual([`${CLE_MODE}=origine`]);
    expect(() => ecrireChoix(leve, 'sombre')).not.toThrow();
  });

  it('SMB-13 : le script d’index.html pose data-choix et data-mode', () => {
    const html = readFileSync(join(import.meta.dirname, '../index.html'), 'utf8');
    const enLigne = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].find(
      (s) => !/\bsrc=/.test(s[1]!),
    );
    expect(enLigne).toBeDefined();
    function executer(choix: string | 'leve' | null): Record<string, string> {
      const attributs: Record<string, string> = {};
      const fenetre = {
        document: {
          documentElement: { setAttribute: (n: string, v: string) => (attributs[n] = v) },
        },
        localStorage: {
          getItem: () => {
            if (choix === 'leve') throw new Error('refusé');
            return choix;
          },
        },
      };
      runInNewContext(enLigne![2]!, { ...fenetre, window: fenetre });
      return attributs;
    }
    expect(executer('origine')).toEqual({ 'data-choix': 'origine', 'data-mode': 'clair' });
    expect(executer('organisation')).toEqual({
      'data-choix': 'organisation',
      'data-mode': 'clair',
    });
    expect(executer('sombre')).toEqual({ 'data-choix': 'sombre', 'data-mode': 'sombre' });
    for (const v of ['clair', 'systeme', 'violet', '', null, 'leve']) {
      expect(executer(v), String(v)).toEqual({
        'data-choix': 'organisation',
        'data-mode': 'clair',
      });
    }
  });

  it('SMB-14 : les couleurs de l’administrateur ne s’appliquent que pour « organisation »', () => {
    const c = {
      barre_laterale: '#14532D',
      barre_active: '#166534',
      bandeau_titre: '#14532D',
      accent: '#15803D',
      barres_gantt: '#166534',
      lignes_groupe: '#F0FDF4',
      teinte_centre: '#D5F5E0',
    };
    expect(couleursAppliquees(c, 'organisation')).toBe(c);
    expect(couleursAppliquees(c, 'origine')).toBeNull();
    expect(couleursAppliquees(c, 'sombre')).toBeNull();
    expect(couleursAppliquees(null, 'organisation')).toBeNull();
  });

  it('SMB-15 : trois options dans l’ordre, avec leurs noms complets', () => {
    expect(OPTIONS_MODE.map((o) => [o.valeur, o.libelle])).toEqual([
      ['origine', 'Clair (couleurs PlanerSource)'],
      ['sombre', 'Sombre'],
      ['organisation', 'Couleurs de l’organisation'],
    ]);
  });
});
