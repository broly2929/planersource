// Lot dates (D-473, SPEC §8 point 13) : AMJ-1 à AMJ-5 ; jour court en lettres (D-474) : AMJ-6. Contrat :
// `src/dates.ts` : formaterJour('AAAA-MM-JJ') → 'AAAA/MM/JJ' ; formaterMois('AAAA-MM') → 'AAAA/MM' ;
//   formaterJourCourt('AAAA-MM-JJ') → 'J mois', mois abrégé en lettres (D-474) ;
//   jourDeInstant(Date) → 'AAAA/MM/JJ' (heure locale) ;
//   datesDansTexte(texte) → texte dont les dates AAAA-MM-JJ entières sont écrites AAAA/MM/JJ.
// `src/saisieDate.ts` : formaterFrappe(texte, type), completer(texte, type), lireSaisie(texte, type) → AAAA-MM-JJ,
//   AAAA-MM ou '' ; messageSaisie(texte, type, min?, max?) → '' si la case est vide ou juste.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  datesDansTexte,
  formaterJour,
  formaterJourCourt,
  formaterMois,
  jourDeInstant,
} from '../src/dates.js';
import { completer, formaterFrappe, lireSaisie, messageSaisie } from '../src/saisieDate.js';

const RACINE = fileURLToPath(new URL('../../..', import.meta.url));

function sources(dossier: string): string[] {
  return readdirSync(join(RACINE, dossier), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(dossier, f));
}

describe('Dates en AAAA/MM/JJ (SPEC §8 point 13)', () => {
  it('AMJ-1 : jour, mois, jour court, instant local', () => {
    expect(formaterJour('2027-01-04')).toBe('2027/01/04');
    expect(formaterMois('2027-01')).toBe('2027/01');
    expect(formaterJourCourt('2027-01-11')).toBe('11 janv.');
    expect(jourDeInstant(new Date(2027, 0, 4, 14, 5))).toBe('2027/01/04');
  });

  it('AMJ-2 : frappe : barres ajoutées, autres écritures comprises, effacement possible', () => {
    const jour = (s: string) => formaterFrappe(s, 'date');
    expect(['2', '2027', '20270', '2027/010', '20270104'].map(jour)).toEqual([
      '2',
      '2027',
      '2027/0',
      '2027/01/0',
      '2027/01/04',
    ]);
    expect(jour('2027-01-04')).toBe('2027/01/04');
    expect(jour('04/01/2027')).toBe('2027/01/04');
    // Texte raccourci d'un caractère : rien n'est remis.
    for (const s of ['2027/01/0', '2027/01/', '2027/01', '2027/', '2027', ''])
      expect(jour(s)).toBe(s);
    expect(formaterFrappe('202703', 'month')).toBe('2027/03');
    expect(formaterFrappe('03/2027', 'month')).toBe('2027/03');
    expect(completer('2027/1/4', 'date')).toBe('2027/01/04');
    expect(completer('2027/3', 'month')).toBe('2027/03');
    expect(completer('demain', 'date')).toBe('demain');
  });

  it('AMJ-3 : lecture : date ou mois réel seulement ; messages', () => {
    expect(lireSaisie('2027/01/04', 'date')).toBe('2027-01-04');
    expect(lireSaisie('2028/02/29', 'date')).toBe('2028-02-29');
    for (const s of ['', '2027', '2027/01', '2027/1/4', '2027/02/29', '2027/13/01', 'demain'])
      expect(lireSaisie(s, 'date')).toBe('');
    expect(lireSaisie('2027/03', 'month')).toBe('2027-03');
    for (const s of ['2027/0', '2027/13', '2027/03/01']) expect(lireSaisie(s, 'month')).toBe('');

    expect(messageSaisie('', 'date')).toBe('');
    expect(messageSaisie('2027/01/04', 'date')).toBe('');
    expect(messageSaisie('2027/02/30', 'date')).toBe('Date attendue au format AAAA/MM/JJ.');
    expect(messageSaisie('2027/13', 'month')).toBe('Mois attendu au format AAAA/MM.');
    const bornes = ['2000-01-01', '2027-01-06'] as const;
    expect(messageSaisie('2027/01/06', 'date', ...bornes)).toBe('');
    for (const s of ['2027/01/07', '1999/12/31'])
      expect(messageSaisie(s, 'date', ...bornes)).toBe(
        'Valeur attendue entre 2000/01/01 et 2027/01/06.',
      );
  });

  it('AMJ-4 : garde : ni champ de date natif, ni date écrite jour d’abord', () => {
    const fautes: string[] = [];
    for (const f of [...sources('packages/web/src'), ...sources('packages/api/src')]) {
      const texte = readFileSync(join(RACINE, f), 'utf8');
      if (/<(Field|input)\b[^>]*?\btype="(date|month)"/.test(texte)) fautes.push(`${f} : natif`);
      // Écriture jour ou mois d'abord : inversion, `${j}/${m}/${a}`, `${m}/${a}`, tranches et `getDate()` en tête.
      if (
        /\.reverse\(\)\s*\.join\('\/'\)|\$\{j\}\/\$\{m\}|\$\{m\}\/\$\{a\}|slice\(5, 7\)\}\/\$|slice\(8, 10\)\}\/\$|getDate\(\)\)\}\/\$/.test(
          texte,
        )
      )
        fautes.push(`${f} : jour ou mois d’abord`);
      // Date AAAA-MM-JJ montrée telle quelle dans une colonne.
      if (/cellule: \(\w+\) => \w+\.(jour|(date|debut|fin(?!d))\w*)\b/.test(texte))
        fautes.push(`${f} : date brute`);
      if (
        /['"`][^'"`\n]*(JJ\/MM|\b\d{2}\/\d{2}\/\d{4})[^'"`\n]*['"`]/.test(
          texte.replace(/^\s*(\/\/|\/?\*).*$/gm, ''),
        )
      )
        fautes.push(`${f} : texte`);
    }
    expect(fautes).toEqual([]);
  });

  it('AMJ-5 : valeurs de l’Historique : dates entières seulement', () => {
    expect(datesDansTexte('2027-01-04')).toBe('2027/01/04');
    expect(datesDansTexte('{"debut":"2027-01-04","nom":"Lot 2027-01"}')).toBe(
      '{"debut":"2027/01/04","nom":"Lot 2027-01"}',
    );
    expect(datesDansTexte('Réf 12027-01-045')).toBe('Réf 12027-01-045');
    expect(datesDansTexte('Étude')).toBe('Étude');
  });
});

describe('Jour court, mois en lettres (SPEC §8 point 13 f)', () => {
  afterEach(() => vi.resetModules());

  it('AMJ-6 : douze mois en français ; « Mon 11 Jan » en anglais', async () => {
    const jours = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}-04`);
    expect(jours.map(formaterJourCourt)).toEqual([
      '4 janv.',
      '4 févr.',
      '4 mars',
      '4 avr.',
      '4 mai',
      '4 juin',
      '4 juil.',
      '4 août',
      '4 sept.',
      '4 oct.',
      '4 nov.',
      '4 déc.',
    ]);
    vi.resetModules();
    const { definirLangue } = await import('../src/langue');
    const { en } = await import('../src/langue/en');
    definirLangue('en', en);
    const { libelleJour } = await import('../src/imputations/logique');
    expect(libelleJour('2027-01-11')).toBe('Mon 11 Jan');
    expect(libelleJour('2027-08-04')).toBe('Wed 4 Aug');
  });
});
