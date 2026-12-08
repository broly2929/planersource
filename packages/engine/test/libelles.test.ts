// Lot libelles (D-400) : LIBW-1 et LIBW-2. Fonctions pures des libellés renommables (SPEC §8 « Paramètres (param, D-374) »
// point 10). Valeurs : défauts du point 10 a et b ; « Actual » et « ETC » : demande du porteur (2026-12-07).
// Contrat (phase verte), `packages/engine/src/libelles.ts`, exporté par l'index du moteur :
//   - `LIBELLES_DEFAUT` = `{ realise: 'Réalisé', reste: 'Reste', code_imputation: "Code d'imputation" }` ;
//   - `libellesEffectifs(propres)` : les trois clés, défauts pour null, undefined, clé absente ou `null` ;
//   - `libelleDerive(gabarit, libelles)` : remplace `{realise}`, `{reste}`, `{code_imputation}` ;
//   - `normaliserLibelle(texte)` : texte rogné, ou null si refusé (vide, plus de 40 points de code, CR, LF ou NUL) ;
//   - `verifierLibelles(libelles)` : null si valides, sinon `{ code: 'libelles_doublon' }`.
import { describe, expect, it } from 'vitest';
import {
  CLES_LIBELLES,
  LIBELLES_DEFAUT,
  libelleDerive,
  libellesEffectifs,
  normaliserLibelle,
  verifierLibelles,
} from '../src/index.js';

describe('Libellés renommables (SPEC §8 point 10)', () => {
  it("LIBW-1-r1 : défauts, libellés effectifs et libellés dérivés (« <Réalisé> à date », « <Reste> à faire », « <Code d'imputation> effectif »)", () => {
    expect(LIBELLES_DEFAUT).toEqual({
      realise: 'Réalisé',
      reste: 'Reste',
      code_imputation: "Code d'imputation",
      terminaison: 'Terminaison',
    });
    expect(libellesEffectifs(null)).toEqual(LIBELLES_DEFAUT);
    expect(libellesEffectifs(undefined)).toEqual(LIBELLES_DEFAUT);
    expect(libellesEffectifs({})).toEqual(LIBELLES_DEFAUT);
    const propres = libellesEffectifs({ realise: 'Actual', reste: 'ETC' });
    expect(propres).toEqual({
      realise: 'Actual',
      reste: 'ETC',
      code_imputation: "Code d'imputation",
      terminaison: 'Terminaison',
    });
    expect(libellesEffectifs({ realise: undefined, reste: 'ETC' }).realise).toBe('Réalisé');
    expect(libelleDerive('{realise} à date', propres)).toBe('Actual à date');
    expect(libelleDerive('{reste} à faire', propres)).toBe('ETC à faire');
    expect(libelleDerive('{code_imputation} effectif', propres)).toBe("Code d'imputation effectif");
    expect(libelleDerive('{realise} / {reste}', propres)).toBe('Actual / ETC');
    expect(libelleDerive('{realise} / {reste}', LIBELLES_DEFAUT)).toBe('Réalisé / Reste');
    expect(libelleDerive('MM/AAAA {realise}', libellesEffectifs({ realise: 'OTP' }))).toBe(
      'MM/AAAA OTP',
    );
  });

  it('LIBW-2-r1 : normalisation (rognage, 1 à 40 points de code, ni CR, LF ni NUL) et doublons sans la casse', () => {
    expect(normaliserLibelle('  Actual  ')).toBe('Actual');
    expect(normaliserLibelle('A'.repeat(40))).toBe('A'.repeat(40));
    expect(normaliserLibelle('😀'.repeat(40))).toBe('😀'.repeat(40));
    for (const refus of ['', '   ', 'A'.repeat(41), '😀'.repeat(41), 'a\rb', 'a\nb', 'a\0b'])
      expect(normaliserLibelle(refus), JSON.stringify(refus)).toBeNull();
    expect(verifierLibelles(LIBELLES_DEFAUT)).toBeNull();
    expect(
      verifierLibelles({
        realise: 'Actual',
        reste: 'ETC',
        code_imputation: 'OTP',
        terminaison: 'EAC',
      }),
    ).toBeNull();
    const doublon = { code: 'libelles_doublon' };
    expect(
      verifierLibelles({
        realise: 'actual',
        reste: 'ACTUAL',
        code_imputation: 'OTP',
        terminaison: 'EAC',
      }),
    ).toEqual(doublon);
    expect(
      verifierLibelles({
        realise: 'Reste',
        reste: 'Reste',
        code_imputation: 'X',
        terminaison: 'EAC',
      }),
    ).toEqual(doublon);
    // Les accents comptent : « Réalisé » et « Realise » sont distincts.
    expect(
      verifierLibelles({
        realise: 'Réalisé',
        reste: 'Realise',
        code_imputation: 'X',
        terminaison: 'EAC',
      }),
    ).toBeNull();
  });

  it('LIBW-5 : caractères de contrôle et de format Unicode (Cc, Cf) refusés ; accents et apostrophe typographique acceptés', () => {
    for (const refus of [
      'A\u200BB',
      '\u200BAB',
      'AB\u200B',
      'A\u200DB',
      'A\u202EB',
      '\uFEFFAB',
      'A\u0007B',
      'A\u0085B',
      'A\u00ADB',
    ])
      expect(normaliserLibelle(refus), JSON.stringify(refus)).toBeNull();
    expect(normaliserLibelle('Réalisé ’26')).toBe('Réalisé ’26');
    expect(normaliserLibelle("D'imputation")).toBe("D'imputation");
    expect(normaliserLibelle('😀')).toBe('😀');
  });
});

describe('Quatrième libellé « Terminaison » (SPEC §8 point 10 b, modifié par D-402)', () => {
  it('LIBW-6-r1 : quatre clés ; `terminaison` défaut « Terminaison » ; gabarit « Écart à {terminaison} (j) » ; quatre libellés distincts sans la casse', () => {
    expect(CLES_LIBELLES).toEqual(['realise', 'reste', 'code_imputation', 'terminaison']);
    expect(LIBELLES_DEFAUT).toEqual({
      realise: 'Réalisé',
      reste: 'Reste',
      code_imputation: "Code d'imputation",
      terminaison: 'Terminaison',
    });
    expect(libellesEffectifs(null).terminaison).toBe('Terminaison');
    expect(libellesEffectifs({}).terminaison).toBe('Terminaison');
    expect(libellesEffectifs({ terminaison: null }).terminaison).toBe('Terminaison');
    const eac = libellesEffectifs({ terminaison: 'EAC' });
    expect(eac).toEqual({ ...LIBELLES_DEFAUT, terminaison: 'EAC' });
    expect(libelleDerive('Écart à {terminaison} (j)', eac)).toBe('Écart à EAC (j)');
    // `{terminaison_milieu}` : le défaut reste « terminaison » au milieu d'une phrase, un libellé choisi est repris tel quel.
    expect(libelleDerive('Écart à {terminaison_milieu} (j)', LIBELLES_DEFAUT)).toBe(
      'Écart à terminaison (j)',
    );
    expect(libelleDerive('Écart à {terminaison_milieu} (j)', eac)).toBe('Écart à EAC (j)');
    expect(libelleDerive('{terminaison}', LIBELLES_DEFAUT)).toBe('Terminaison');
    expect(libelleDerive('{terminaison}', eac)).toBe('EAC');

    expect(verifierLibelles(LIBELLES_DEFAUT)).toBeNull();
    expect(verifierLibelles(eac)).toBeNull();
    for (const doublon of [
      { ...LIBELLES_DEFAUT, terminaison: 'RESTE' },
      { ...LIBELLES_DEFAUT, terminaison: 'réalisé' },
      { ...LIBELLES_DEFAUT, terminaison: "CODE D'IMPUTATION" },
      { ...LIBELLES_DEFAUT, reste: 'terminaison' },
    ])
      expect(verifierLibelles(doublon), JSON.stringify(doublon)).toEqual({
        code: 'libelles_doublon',
      });
    // Même règle de forme que les trois autres.
    expect(normaliserLibelle(' EAC ')).toBe('EAC');
    expect(normaliserLibelle('A'.repeat(41))).toBeNull();
    expect(normaliserLibelle('E​AC')).toBeNull();
  });
});
