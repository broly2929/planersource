// Lot rex-chemins (D-343) : API, CRA-1, CRP-1, CRE-1, CRE-2 (SPEC, section « Chemin des parents : Accueil et
// Pilotage (rex-chemins, D-343) », points 1 à 3). Jeu : rex-chemins-helpers.ts. Date du jour du serveur : 15/02/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import { appel, J_FEVRIER, sansEffet } from './mesures-helpers.js';
import { enregistrer } from './arretes-helpers.js';
import { creerMondeChemins } from './rex-chemins-helpers.js';

type Objet = Record<string, unknown>;
interface Parent {
  id: number;
  wbs: string;
  nom: string;
}

const PHASE = { wbs: '1', nom: 'Phase' };
const LOT = { wbs: '2', nom: 'Lot' };
const SOUS_LOT = { wbs: '2.1', nom: 'Sous-lot' };
const sansId = (p: Parent[]) => p.map(({ wbs, nom }) => ({ wbs, nom }));

/** Toutes les clés d'un document JSON, à tout niveau. */
function toutesLesCles(v: unknown, sortie = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) toutesLesCles(x, sortie);
  else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      sortie.add(k);
      toutesLesCles(x, sortie);
    }
  }
  return sortie;
}

describe('Chemin des parents : API (SPEC points 1 à 3)', () => {
  const ctx = useTestApp(() => J_FEVRIER);

  async function lirePlanning(qui: Acteur, ressource: Acteur) {
    const r = await appel(ctx, qui).get(`/api/ressources/${ressource.id}/planning`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as {
      lignes: { activite: { nom: string; wbs: string; parents: Parent[] } }[];
    };
  }

  it('CRA-1 : `activite.parents` (Étude [Phase 1], Test [Lot 2, Sous-lot 2.1], Réalisation []), ordre des lignes inchangé, base inchangée', async () => {
    const m = await creerMondeChemins(ctx);
    const plan = await sansEffet(ctx, 200, () =>
      appel(ctx, m.adm).get(`/api/ressources/${m.alice.id}/planning`),
    );
    const lignes = (plan.json() as Awaited<ReturnType<typeof lirePlanning>>).lignes;
    expect(lignes.map((l) => l.activite.nom)).toEqual(['Étude', 'Test', 'Maquette', 'Réalisation']);
    const parNom = new Map(lignes.map((l) => [l.activite.nom, sansId(l.activite.parents)]));
    expect(parNom.get('Étude')).toEqual([PHASE]);
    expect(parNom.get('Maquette')).toEqual([PHASE]);
    expect(parNom.get('Test')).toEqual([LOT, SOUS_LOT]);
    expect(parNom.get('Réalisation')).toEqual([]);
    // identifiants : ceux des activités parentes, de la racine vers le parent direct
    const test = lignes.find((l) => l.activite.nom === 'Test')!;
    expect(test.activite.parents.every((p) => Number.isInteger(p.id))).toBe(true);
    // chef de projet et leader métier : mêmes parents
    for (const qui of [m.chefA, m.leader]) {
      const l = (await lirePlanning(qui, m.alice)).lignes;
      expect(l.map((x) => sansId(x.activite.parents))).toEqual(
        lignes.map((x) => sansId(x.activite.parents)),
      );
    }
  });

  it('CRP-1 : `GET /api/charge?mesures=oui` : `activites[].parents` ; sans `mesures`, aucune clé `parents`', async () => {
    const m = await creerMondeChemins(ctx);
    const sans = await appel(ctx, m.adm).get('/api/charge?debut=2027-01');
    expect(sans.statusCode).toBe(200);
    expect(toutesLesCles(sans.json()).has('parents')).toBe(false);
    for (const qui of [m.adm, m.chefB, m.leader]) {
      const r = await appel(ctx, qui).get('/api/charge?debut=2027-01&mesures=oui');
      expect(r.statusCode, r.body).toBe(200);
      const f = r.json() as { activites: { nom: string; parents: Parent[] }[] };
      const parNom = new Map(f.activites.map((a) => [a.nom, sansId(a.parents)]));
      expect(parNom.get('Étude')).toEqual([PHASE]);
      expect(parNom.get('Maquette')).toEqual([PHASE]);
      expect(parNom.get('Test')).toEqual([LOT, SOUS_LOT]);
      expect(parNom.get('Réalisation')).toEqual([]);
    }
  });
});

describe('Exports inchangés avec des parents (SPEC point 3)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const BOM = '﻿';
  const MOIS = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}/2027`).join(
    ';',
  );
  const ZEROS = ';0;0;0;0;0;0;0;0;0;0;0';
  const lignes = (corps: string) => corps.replace(BOM, '').split('\r\n').filter(Boolean);

  it('CRE-1 : export du tableau, Charge : « Par projet » octet pour octet, « Par ressource » sans ligne de chemin ; Coût : mêmes lignes de données', async () => {
    const m = await creerMondeChemins(ctx);
    const projet = await sansEffet(ctx, 200, () =>
      appel(ctx, m.adm).get(
        '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet',
      ),
    );
    expect(projet.body).toBe(
      `${BOM}${[
        `Projet;Activité;Ressource;${MOIS}`,
        `CH1 · Alpha;;;6${ZEROS}`,
        `CH1 · Alpha;1.1 Étude;;3${ZEROS}`,
        `CH1 · Alpha;1.1 Étude;Alice;3${ZEROS}`,
        `CH1 · Alpha;1.2 Maquette;;2${ZEROS}`,
        `CH1 · Alpha;1.2 Maquette;Alice;2${ZEROS}`,
        `CH1 · Alpha;2.1.1 Test;;1${ZEROS}`,
        `CH1 · Alpha;2.1.1 Test;Alice;1${ZEROS}`,
        `CH2 · Beta;;;4${ZEROS}`,
        `CH2 · Beta;1 Réalisation;;4${ZEROS}`,
        `CH2 · Beta;1 Réalisation;Alice;4${ZEROS}`,
      ].join('\r\n')}\r\n`,
    );
    const ressource = await sansEffet(ctx, 200, () =>
      appel(ctx, m.adm).get(
        '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource',
      ),
    );
    const l = lignes(ressource.body).filter((x) => !/^Alice;(Disponible|Écart);/.test(x));
    expect(l).toEqual([
      `Ressource;Projet;Activité;${MOIS}`,
      `Alice;;;10${ZEROS}`,
      `Alice;CH1 · Alpha;;6${ZEROS}`,
      `Alice;CH1 · Alpha;1.1 Étude;3${ZEROS}`,
      `Alice;CH1 · Alpha;1.2 Maquette;2${ZEROS}`,
      `Alice;CH1 · Alpha;2.1.1 Test;1${ZEROS}`,
      `Alice;CH2 · Beta;;4${ZEROS}`,
      `Alice;CH2 · Beta;1 Réalisation;4${ZEROS}`,
    ]);
    const cout = await sansEffet(ctx, 200, () =>
      appel(ctx, m.adm).get(
        '/api/pilotage/export?debut=2027-01&affichage=cout&regroupement=projet',
      ),
    );
    expect(lignes(cout.body)).toHaveLength(lignes(projet.body).length);
    expect(cout.body).not.toMatch(/Phase|Lot/);
  });

  it('CRE-2 : export de l’arrêté : une ligne par paire et par mois, aucune ligne de chemin', async () => {
    const m = await creerMondeChemins(ctx);
    const a = await enregistrer(ctx, m.adm, 'Février', J_FEVRIER);
    const r = await sansEffet(ctx, 200, () => appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`));
    const l = lignes(r.body);
    expect(l).toHaveLength(1 + 4);
    expect(r.body).not.toMatch(/Phase|Lot|Sous-lot/);
    expect(l.slice(1).map((x) => x.split(';').slice(0, 5))).toEqual([
      ['CH1 · Alpha', '', '1.1 Étude', 'Alice', '01/2027'],
      ['CH1 · Alpha', '', '1.2 Maquette', 'Alice', '01/2027'],
      ['CH1 · Alpha', '', '2.1.1 Test', 'Alice', '01/2027'],
      ['CH2 · Beta', '', '1 Réalisation', 'Alice', '01/2027'],
    ]);
  });
});

export type { Objet };
