// Lot langue-2 (D-471 ; SPEC §8 « Paramètres (param, D-374) » point 12 e, f) : LNGW-5 à LNGW-9, LNGW-14, LNGW-15.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '../src/langue/en';
import { trouverTextesBruts } from './garde-langue';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const fichiers = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? fichiers(join(dossier, e.name))
      : /\.tsx?$/.test(e.name)
        ? [join(dossier, e.name)]
        : [],
  );

/** Textes sans traduction, voulus : noms propres, codes, gabarits techniques. Un ajout ici se justifie. */
const PERMIS = new Set([
  // Codes de mode, de type de dépendance, de pays, de monnaie.
  ...['ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'REGUL', 'ETAL', 'MAN', 'EQUIPE'],
  ...['FD', 'DD', 'FF', 'TH', 'SE', 'IN-KA', 'EUR', 'NFD'],
  // Noms propres et sigles.
  ...['PlanerSource', 'WBS', 'FR', 'EN', 'Français', 'English', '{0} · PlanerSource', 'v{0} · {1}'],
  // Refus de l'API comparé au texte reçu ; affiché par `t()`.
  'Calcul en cours, réessayez',
  // Technique : clés de stockage, styles, gabarits de libellés renommables.
  ...['planersource.recalculAuto', 'translate(0 {0})', 'translateY(var(--defilement-gantt, 0px))'],
  ...['{realise} / {reste}', 'HTTP {0}', '&nbsp;', 'fr-FR', 'en-GB'],
]);

describe('Textes des écrans (SPEC §8 point 12 e)', () => {
  it('LNGW-5 : le détecteur trouve un texte brut et laisse passer ce qui n’est pas un texte', () => {
    const source = `
      const a = <p title="Aide" className="flex Gap">Bonjour {t('Nom')}</p>;
      const b = { titre: 'Début', 'Clé serveur': 1, c: \`Reste \${n} j\` };
      const d = [{ libelle: 'matin' }, x ? t('début') : 'fin', \`, jours en surcharge : \${l}\`];
      if (e.erreur === 'Texte serveur') f('px-3 py-2');`;
    expect(trouverTextesBruts(source, true).map((x) => x.texte)).toEqual([
      'Aide',
      'Bonjour',
      'Début',
      'Reste {0} j',
      'matin',
      'fin',
      ', jours en surcharge : {0}',
    ]);
  });

  it('LNGW-6 : aucun texte d’écran hors de `t()`', () => {
    const bruts = fichiers(SRC)
      .filter((f) => !f.includes('/langue/'))
      .flatMap((f) =>
        trouverTextesBruts(readFileSync(f, 'utf8'), f.endsWith('x'))
          .filter((x) => !PERMIS.has(x.texte))
          .map((x) => `${relative(SRC, f)}:${x.ligne} ${x.texte}`),
      );
    expect(bruts).toEqual([]);
  });

  it('LNGW-7 : chaque traduction garde les valeurs `{n}` de sa clé, sans texte vide ni ponctuation française', () => {
    const valeurs = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();
    for (const [cle, texte] of Object.entries(en)) {
      expect(texte.trim(), cle).not.toBe('');
      expect(valeurs(texte), cle).toEqual(valeurs(cle));
      expect(texte, cle).not.toMatch(/[«»]| [:;?!]/);
      expect(/^\s/.test(texte), cle).toBe(/^\s/.test(cle));
    }
  });
});

describe('Écrans en anglais (SPEC §8 point 12 e, f)', () => {
  afterEach(() => vi.resetModules());
  const enAnglais = async () => {
    vi.resetModules();
    const langue = await import('../src/langue');
    langue.definirLangue('en', en);
  };

  it('LNGW-8 : formats : point décimal, « d », semaines « W », montants, dates AAAA/MM/JJ', async () => {
    await enAnglais();
    const g = await import('../src/gantt/libelles');
    expect(g.formaterNombre(2.5)).toBe('2.5');
    expect(g.formaterDate('2027-01-04')).toBe('2027/01/04');
    expect(g.formaterEcartClient(-3)).toBe('−3 d');
    const { formatMontant, analyserMontant } = await import('../src/couts');
    expect(formatMontant(1234.5, 'EUR')).toBe('€1,234.50');
    expect(formatMontant(-0.001, 'EUR')).toBe('€0.00');
    // La saisie accepte la virgule et le point dans les deux langues.
    expect(analyserMontant('12,5')).toBe(12.5);
    expect(analyserMontant('12.5')).toBe(12.5);
    const { entetes } = await import('../src/gantt/entetes');
    const e = entetes({ debut: '2027-03-01', fin: '2027-03-14' }, 'semaine');
    expect(e.haut.map((c) => c.libelle)).toEqual(['March 2027']);
    expect(e.bas.map((c) => c.libelle)).toEqual(['W09', 'W10']);
  });

  it('LNGW-9 : libellés renommables : défaut traduit, libellé choisi repris tel quel', async () => {
    await enAnglais();
    const { libellesDe } = await import('../src/libelles');
    expect(libellesDe(null)).toEqual({
      realise: 'Actual',
      reste: 'Remaining',
      code_imputation: 'Charge code',
      terminaison: 'At completion',
    });
    expect(libellesDe({ libelles: { reste: 'ETC' } }).reste).toBe('ETC');
  });

  it('LNGW-14 : aucun nombre affiché n’impose la virgule hors de `nombreAffiche`', () => {
    const fautifs = fichiers(SRC)
      .filter((f) => !f.endsWith('langue/index.ts'))
      .filter((f) =>
        /replace\(\s*(['"]\.['"]|\/\\\.\/g?),\s*['"],['"]\s*\)/.test(readFileSync(f, 'utf8')),
      )
      .map((f) => relative(SRC, f));
    expect(fautifs).toEqual([]);
  });

  it('LNGW-15 : accords (zéro au pluriel en anglais) et « Reste à faire »', async () => {
    const francais = await import('../src/langue');
    expect([0, 1, 2].map(francais.pluriel)).toEqual([false, false, true]);
    const { resteAFaire: enFrancais, libellesDe: libellesFr } = await import('../src/libelles');
    expect(enFrancais(libellesFr(null))).toBe('Reste à faire');
    expect(enFrancais(libellesFr(null), true)).toBe('Reste à faire (j)');
    await enAnglais();
    const { pluriel } = await import('../src/langue');
    expect([0, 1, 2].map(pluriel)).toEqual([true, false, true]);
    const { phraseNombreProjets } = await import('../src/calcul/dernier');
    expect(phraseNombreProjets(0)).toBe('All open projects are recalculated (0 projects).');
    const { resteAFaire, libellesDe } = await import('../src/libelles');
    expect(resteAFaire(libellesDe(null))).toBe('Remaining work');
    expect(resteAFaire(libellesDe(null), true)).toBe('Remaining work (d)');
    expect(resteAFaire(libellesDe({ libelles: { reste: 'ETC' } }))).toBe('ETC to do');
  });
});
