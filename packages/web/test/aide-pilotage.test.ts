// Lot aide-pilotage (D-352) : bouton d'aide des trois onglets du Pilotage (SPEC §12.7 point 17), AIP-1 à AIP-6.
// Révision D-358 (-r1, D-031, D-271) : AIP-1, AIP-3, E2E-925, E2E-926 portent le texte d'aide « Plan de charge » du point 34 (SPEC §12.7, D-356).
// Révision D-508 (D-271) : quatrième onglet « Sur mesure » dans AIP-1-r2, AIP-2-r1 et AIP-3-r2.
// Révision D-527 (D-271) : cinquième onglet « Occupation » dans AIP-1-r3, AIP-2-r2 et AIP-3-r3.
// Contrat : `screens/pilotage/aide-logique.ts` exporte TEXTES_AIDE ({ titre, texte } par onglet), ETAT_AIDE_FERME et
// `reduireAide(etat, evenement)` (fonction pure) ; `screens/pilotage/AideOnglet.tsx` exporte `AideOnglet({ onglet, etat,
// envoyer })`, rendu du bouton « ? » et de l'encadré selon l'état. Pas d'environnement DOM : rendu serveur et fonctions pures.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AideOnglet } from '../src/screens/pilotage/AideOnglet.js';
import {
  ETAT_AIDE_FERME,
  reduireAide,
  TEXTES_AIDE,
  type OngletAide,
} from '../src/screens/pilotage/aide-logique.js';

const ONGLETS: OngletAide[] = ['charge', 'arretes', 'ecarts', 'occupation', 'sur-mesure'];
const NOMS: Record<OngletAide, string> = {
  charge: 'Plan de charge',
  arretes: 'Bilan à date',
  ecarts: 'Analyse des écarts',
  occupation: 'Occupation',
  'sur-mesure': 'Sur mesure',
};
const TEXTES: Record<OngletAide, string> = {
  charge:
    'Charge ou coût de chaque ressource et de chaque projet sur la période choisie, 12 mois par défaut, recalculés à chaque lecture. Le leader métier voit la charge seulement, sans montants. Pour des chiffres figés à une date, voir Bilan à date.',
  arretes:
    "Reporting de tous vos projets, avec des chiffres figés à une date : un bilan enregistré ne change plus, même si le planning ou les imputations évoluent. Administrateur et chef de projet ; seul l'administrateur supprime un bilan. Pour suivre un projet face à sa référence, voir Analyse des écarts.",
  ecarts:
    'Un projet étudié dans le temps : sa charge et ses dates actuelles comparées à une version de référence enregistrée. Enregistrer une référence demande le droit de modifier le projet. Pour des chiffres de tous vos projets à une date, voir Bilan à date.',
  occupation:
    'Part du temps disponible déjà prise, par mois, pour chaque équipe et chaque personne : charge réalisée et planifiée, divisée par le disponible du Plan de charge. Une personne sans activité est disponible dans le mois, sans aucune charge.',
  'sur-mesure':
    'Composez votre tableau : les lignes et leur ordre, la charge imputée ou restante, et le découpage en colonnes. Partez d’un exemple, puis enregistrez votre vue pour la retrouver. Tout est en jours, sans montants ni noms de personnes.',
};

const rendre = (onglet: OngletAide, ouvert: OngletAide | null) =>
  renderToStaticMarkup(
    createElement(AideOnglet, {
      onglet,
      etat: { ouvert, focusBouton: false },
      envoyer: () => undefined,
    }),
  );
// Décode les entités HTML du rendu serveur (apostrophes, espaces insécables conservés tels quels).
const texteDe = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');

describe('Aide des onglets du Pilotage (D-352)', () => {
  it('AIP-1-r3 : textes exacts des cinq aides, titre = nom de l’onglet', () => {
    for (const o of ONGLETS) {
      expect(TEXTES_AIDE[o].titre, o).toBe(NOMS[o]);
      expect(TEXTES_AIDE[o].texte, o).toBe(TEXTES[o]);
    }
  });

  it('AIP-2-r2 : rendu fermé : bouton « ? » nommé « Aide : <onglet> », aria-expanded faux, aucun encadré ni aria-controls', () => {
    for (const o of ONGLETS) {
      const html = rendre(o, null);
      expect(html, o).toContain(`aria-label="Aide : ${NOMS[o]}"`);
      expect(html, o).toContain('aria-expanded="false"');
      expect(texteDe(html), o).toContain('?');
      expect(html, o).not.toContain('aria-controls');
      expect(html, o).not.toContain(TEXTES[o].slice(0, 20));
    }
    // Ouvert sur un autre onglet : cet onglet reste fermé.
    expect(rendre('charge', 'ecarts')).toContain('aria-expanded="false"');
  });

  it('AIP-3-r3 : rendu ouvert : aria-expanded vrai, aria-controls = id de l’encadré non modal, titre et texte', () => {
    for (const o of ONGLETS) {
      const html = rendre(o, o);
      expect(html, o).toContain('aria-expanded="true"');
      const id = /aria-controls="([^"]+)"/.exec(html)?.[1];
      expect(id, o).toBeTruthy();
      expect(html, o).toContain(`id="${id}"`);
      expect(html, o).not.toContain('role="dialog"');
      expect(html, o).not.toContain('aria-modal');
      const t = texteDe(html);
      expect(t, o).toContain(NOMS[o]);
      expect(t, o).toContain(TEXTES[o]);
    }
  });

  it('AIP-4 : réducteur : clic ouvre puis ferme ; Échap ferme et demande le focus ; dehors ferme sans focus ; Échap fermé sans effet', () => {
    const ouvert = reduireAide(ETAT_AIDE_FERME, { type: 'basculer', onglet: 'charge' });
    expect(ouvert).toEqual({ ouvert: 'charge', focusBouton: false });
    expect(reduireAide(ouvert, { type: 'basculer', onglet: 'charge' })).toEqual({
      ouvert: null,
      focusBouton: false,
    });
    expect(reduireAide(ouvert, { type: 'echap' })).toEqual({ ouvert: null, focusBouton: true });
    expect(reduireAide(ouvert, { type: 'dehors' })).toEqual({ ouvert: null, focusBouton: false });
    expect(reduireAide(ETAT_AIDE_FERME, { type: 'echap' })).toEqual(ETAT_AIDE_FERME);
    expect(reduireAide(ETAT_AIDE_FERME, { type: 'dehors' })).toEqual(ETAT_AIDE_FERME);
  });

  it('AIP-5 : réducteur : un seul ouvert ; changement d’onglet ferme', () => {
    const a = reduireAide(ETAT_AIDE_FERME, { type: 'basculer', onglet: 'charge' });
    expect(reduireAide(a, { type: 'basculer', onglet: 'ecarts' }).ouvert).toBe('ecarts');
    expect(reduireAide(a, { type: 'changement-onglet' })).toEqual({
      ouvert: null,
      focusBouton: false,
    });
    expect(reduireAide(ETAT_AIDE_FERME, { type: 'changement-onglet' })).toEqual(ETAT_AIDE_FERME);
  });

  it('AIP-6 : aucune mémorisation ni appel réseau dans les modules d’aide', () => {
    for (const f of ['aide-logique.ts', 'AideOnglet.tsx']) {
      const src = readFileSync(new URL(`../src/screens/pilotage/${f}`, import.meta.url), 'utf8');
      expect(src, f).not.toMatch(
        /from '(\.\.\/)+api'|stockageNavigateur|localStorage|sessionStorage|fetch\(/,
      );
    }
  });
});
