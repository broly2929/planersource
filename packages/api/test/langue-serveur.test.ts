// Lot langue-3 (D-472 ; SPEC §8 « Paramètres (param, D-374) » point 12 b, e, f) : textes du serveur en anglais, LNG-7 à
// LNG-13. Mêmes valeurs que les exemples français de la SPEC (§12.4, §12.7 point 16, §7 point 8) ; seuls les textes changent.
import { describe, expect, it } from 'vitest';
import { LIBELLES_DEFAUT } from '@planersource/engine';
import {
  catalogueAvec,
  celluleColonne,
  construireTableau,
  lignesExport,
  type EntreeTableau,
} from '../src/charge/tableau.js';
import type { Ecarts } from '../src/ecarts/calcul.js';
import { exporterEcarts } from '../src/ecarts/export.js';
import { libellesDans, textesDe } from '../src/langue/serveur.js';
import { BOM, enregistrer, fichier, mondeArretes } from './arretes-helpers.js';
import { creerMondeCouts, JOUR } from './couts-helpers.js';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, type Acteur } from './lot1-helpers.js';
import { J_DIRECT } from './mesures-helpers.js';

const EN = textesDe('en');

const parler = (ctx: TestCtx, qui: Acteur, langue: 'fr' | 'en' | null) =>
  ctx.pool.query('UPDATE utilisateur SET langue = $2 WHERE id = $1', [qui.id, langue]);
/** Utilisateur supprimé, comme la route le laisse (D-326) ; ses feuilles et ses assignations restent. */
const supprimer = (ctx: TestCtx, qui: Acteur) =>
  ctx.pool.query(
    `UPDATE utilisateur SET supprime_le = now(), actif = false, login = NULL, email = NULL, mot_de_passe_hash = NULL
      WHERE id = $1`,
    [qui.id],
  );
const lignesDe = (corps: string): string[] => corps.replace(BOM, '').split('\r\n');

function entree(affichage: EntreeTableau['affichage']): EntreeTableau {
  return {
    affichage,
    regroupement: 'ressource',
    equipes: [],
    finances: true,
    charge: {
      mois: ['2027-01'],
      date_lecture: '2027-01-15',
      ressources: [{ ressource_id: 1, nom: 'Alice', actif: false, equipe_id: null }],
      projets: [
        {
          projet_id: 1,
          code: 'P1',
          nom: 'Projet un',
          parent_id: null,
          otp_effectif: null,
          chef: 'Chef (supprimé)',
          debut_planifie: null,
          fin_planifiee: null,
          clos: true,
        },
      ],
      activites: [
        {
          element_id: 1,
          projet_id: 1,
          wbs: '1',
          nom: 'Analyse',
          otp_effectif: null,
          debut_planifie: '2027-01-04',
          fin_planifiee: null,
        },
      ],
      disponibles: [{ ressource_id: 1, mois: '2027-01', disponible: 2 }],
      lignes: [
        {
          ressource_id: 1,
          projet_id: 1,
          element_id: 1,
          mois: '2027-01',
          planifie: 1.25,
          reel: 1.25,
        },
      ],
      mesures: [],
      mois_jours: [
        {
          ressource_id: 1,
          projet_id: 1,
          element_id: 1,
          mois: '2027-01',
          realise: 1.25,
          reste: 1.25,
        },
      ],
    },
    couts: {
      lignes: [
        {
          ressource_id: 1,
          projet_id: 1,
          element_id: 1,
          mois: '2027-01',
          realise: 1000,
          realise_non_valide: 0,
          reste: 234.5,
          cout: 1234.5,
          taux_manquant: false,
        },
      ],
      mesures: [],
      taux_du_jour: [{ ressource_id: 1, montant: 500, source: 'equipe' }],
    },
  };
}

describe('Tableau de Pilotage en anglais (SPEC §8 point 12 e, f)', () => {
  it('LNG-7 : libellés, titres des cases, nombres, montants ; sans langue, français', () => {
    const charge = construireTableau({ ...entree('charge'), textes: EN });
    expect(charge.lignes.map((l) => l.libelle)).toEqual([
      'Alice (inactive)',
      'Available',
      'Projet un',
      '1 Analyse',
    ]);
    expect(charge.lignes[0]!.mois[0]).toMatchObject({
      texte: '2.5',
      titre: 'Work 2.5 d, available 2 d, variance −0.5 d',
      alerte: true,
    });
    expect(celluleColonne(charge, charge.lignes[2]!, 'projet.clos')).toMatchObject({
      texte: 'Yes',
      csv: ['yes'],
    });
    expect(celluleColonne(charge, charge.lignes[2]!, 'projet.chef').texte).toBe('Chef (deleted)');
    expect(celluleColonne(charge, charge.lignes[3]!, 'activite.debut').texte).toBe('2027/01/04');

    const cout = construireTableau({ ...entree('cout'), textes: EN });
    expect(cout.lignes[0]!.mois[0]).toMatchObject({
      texte: '€1,234.50',
      titre: 'Actual €1,000.00, remaining €234.50',
    });
    expect(celluleColonne(cout, cout.lignes[0]!, 'ressource.taux').texte).toBe('€500.00 (team)');

    const rr = construireTableau({ ...entree('realise-reste'), textes: EN });
    expect(rr.lignes[0]!.mois[0]!.titre).toBe('Actual 1.25 d');
    expect(rr.lignes[0]!.moisReste![0]!.titre).toBe('Remaining 1.25 d');

    const equipe = construireTableau({
      ...entree('charge'),
      regroupement: 'equipe',
      textes: EN,
    });
    expect(equipe.lignes[0]!.libelle).toBe('No team');
    expect(lignesExport(equipe, []).lignes.slice(0, 3)).toEqual([
      ['No team', '', '', '', 2.5],
      ['No team', 'Available', '', '', 2],
      ['No team', 'Variance', '', '', -0.5],
    ]);

    const francais = construireTableau(entree('charge'));
    expect(francais).not.toHaveProperty('textes');
    expect(francais.lignes[0]!.libelle).toBe('Alice (inactif)');
    expect(francais.lignes[0]!.mois[0]!.titre).toBe('Charge 2,5 j, disponible 2 j, écart −0,5 j');
  });

  it('LNG-8 : catalogue des colonnes : libellés, menus, libellé renommé repris tel quel', () => {
    const de = (libelles: typeof LIBELLES_DEFAUT) =>
      new Map(catalogueAvec(libelles, EN).map((c) => [c.id, c.libelleMenu]));
    const defaut = de(libellesDans(EN, LIBELLES_DEFAUT));
    expect(Object.fromEntries(defaut)).toEqual({
      'ressource.equipe': 'Team',
      'ressource.taux': 'Today’s rate',
      'ressource.disponible': 'Available (12 months)',
      'ressource.ecart': 'Variance (12 months)',
      'projet.code': 'Code',
      'projet.otp': 'Charge code',
      'projet.chef': 'Project manager',
      'projet.debut': 'Scheduled start (project)',
      'projet.fin': 'Scheduled end (project)',
      'projet.clos': 'Closed',
      'activite.wbs': 'WBS',
      'activite.otp': 'Effective charge code',
      'activite.debut': 'Scheduled start (activity)',
      'activite.fin': 'Scheduled end (activity)',
      'mesure.total': 'Period total',
      'mesure.realise': 'Actual to date',
      'mesure.reste': 'Remaining work',
      'mesure.terminaison': 'At completion',
      'mesure.vendu': 'Sold (d)',
      'mesure.ecart_terminaison': 'Variance at completion (d)',
    });
    const renomme = de(
      libellesDans(EN, { ...LIBELLES_DEFAUT, terminaison: 'EAC', code_imputation: 'OTP' }),
    );
    expect(renomme.get('mesure.terminaison')).toBe('EAC');
    expect(renomme.get('mesure.ecart_terminaison')).toBe('Variance to EAC (d)');
    expect(renomme.get('activite.otp')).toBe('OTP (effective)');
    expect(renomme.get('mesure.reste')).toBe('Remaining work');
  });
});

describe('Langue des exports (SPEC §8 point 12 b, e)', () => {
  const ctx = useTestApp(() => JOUR);
  const COUTS_FR = fichier([
    "WBS;Activité;Code d'imputation;Charge assignée;Charge réelle;Reste;Coût planifié;Coût imputé;Coût réel;Taux manquant",
    '1;P;OTP-A;7;0;7;3000;0;3000;oui',
    '1.1;F1;OTP-A;5;0;5;3000;0;3000;non',
    '1.2;F2;OTP-A;2;0;2;0;0;0;oui',
    'Total;;;7;0;7;3000;0;3000;oui',
  ]);
  const COUTS_EN = fichier([
    'WBS;Activity;Charge code;Assigned work;Actual work;Remaining;Planned cost;Logged cost;Actual cost;Missing rate',
    '1;P;OTP-A;7;0;7;3000;0;3000;yes',
    '1.1;F1;OTP-A;5;0;5;3000;0;3000;no',
    '1.2;F2;OTP-A;2;0;2;0;0;0;yes',
    'Total;;;7;0;7;3000;0;3000;yes',
  ]);

  it('LNG-9 : export des coûts dans la langue du compte, sinon de l’instance', async () => {
    const m = await creerMondeCouts(ctx);
    const lire = async (qui: Acteur) =>
      (await appel(ctx, qui).get(`/api/projets/${m.projet.id}/couts/export`)).body;
    expect(await lire(m.admin)).toBe(COUTS_FR);
    await parler(ctx, m.admin, 'en');
    expect(await lire(m.admin)).toBe(COUTS_EN);
    expect(await lire(m.chef)).toBe(COUTS_FR);
    // Instance en anglais : un compte sans choix suit l'instance, un compte en français garde le français.
    const r = await appel(ctx, m.admin).patch('/api/parametres', { langue: 'en' });
    expect(r.statusCode, r.body).toBe(200);
    expect(await lire(m.chef)).toBe(COUTS_EN);
    await parler(ctx, m.chef, 'fr');
    expect(await lire(m.chef)).toBe(COUTS_FR);
  });
});

describe('Exports du Pilotage et du bilan en anglais (SPEC §8 point 12 e, f)', () => {
  const ctx = useTestApp(() => J_DIRECT);
  /** Lignes de l'exemple du bilan (§12.7 point 16) : seuls les mots fixes changent. */
  const enAnglais = (corps: string) =>
    lignesDe(corps)
      .slice(1)
      .map((l) => l.replaceAll(';non', ';no').replaceAll(';oui', ';yes'));

  it('LNG-10 : export du Pilotage, en direct et sur un bilan', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const lire = async (requete: string) => {
      const r = await appel(ctx, m.adm).get(`/api/pilotage/export?debut=2027-01&${requete}`);
      expect(r.statusCode, r.body).toBe(200);
      return lignesDe(r.body);
    };
    const DIRECT =
      'fin=2027-03&affichage=charge&regroupement=projet&colonnes=mesure.realise,mesure.reste';
    const RESSOURCES = 'fin=2027-03&affichage=charge&regroupement=ressource';
    const BILAN = `affichage=realise-reste&regroupement=projet&colonnes=mesure.terminaison&arrete=${a.id}`;
    const francais = {
      direct: await lire(DIRECT),
      ressources: await lire(RESSOURCES),
      bilan: await lire(BILAN),
    };
    await parler(ctx, m.adm, 'en');
    const direct = await lire(DIRECT);
    expect(direct[0]).toBe(
      'Project;Activity;Resource;Actual to date;Remaining work;2027/01;2027/02;2027/03',
    );
    // Virgule décimale gardée (point 12 f) ; valeurs de SNV-1.
    expect(direct).toContain('PT · Projet test;1 Conception;Alice;3;1,5;1;2,5;1');
    expect(direct.slice(1)).toEqual(francais.direct.slice(1));
    expect(await lire(RESSOURCES)).toEqual([
      'Resource;Project;Activity;2027/01;2027/02;2027/03',
      ...francais.ressources
        .slice(1)
        .map((l) => l.replace(';Disponible;', ';Available;').replace(';Écart;', ';Variance;')),
    ]);
    const bilan = await lire(BILAN);
    expect(bilan[0]!.split(';').slice(0, 6)).toEqual([
      'Project',
      'Activity',
      'Resource',
      'At completion',
      '2027/01 Actual',
      '2027/01 Remaining',
    ]);
    expect(bilan.slice(1)).toEqual(francais.bilan.slice(1));
  });

  it('LNG-11 : export du bilan ; données enregistrées sans traduction', async () => {
    const m = await mondeArretes(ctx);
    await supprimer(ctx, m.alice);
    const a = await enregistrer(ctx, m.adm);
    await parler(ctx, m.adm, 'en');
    const b = await enregistrer(ctx, m.adm, 'Février bis');
    const lire = async (id: number) =>
      (await appel(ctx, m.adm).get(`/api/arretes/${id}/export`)).body;
    const anglais = await lire(a.id);
    expect(lignesDe(anglais)[0]).toBe(
      'Project;Charge code;Activity;Resource;Month;Actual (d);Remaining (d);At completion (d);Actual (€);Remaining (€);At completion (€);Sold (d);Variance at completion (d);Missing rate;Schedule not recalculated',
    );
    expect(anglais).toContain(';Alice (deleted);');
    expect(await lire(b.id)).toBe(anglais);
    await parler(ctx, m.adm, 'fr');
    const francais = await lire(b.id);
    expect(francais).toContain(';Alice (supprimé);');
    expect(await lire(a.id)).toBe(francais);
    expect(lignesDe(anglais).slice(1)).toEqual(
      enAnglais(francais).map((l) => l.replace('(supprimé)', '(deleted)')),
    );
  });

  it('LNG-12-r1 : export des imputations : en-têtes, statuts, « (deleted) »', async () => {
    const m = await mondeArretes(ctx);
    await supprimer(ctx, m.alice);
    const lire = async () =>
      (await appel(ctx, m.adm).get('/api/imputations/export?du=2027-01-01&au=2027-02-28')).body;
    const francais = lignesDe(await lire());
    await parler(ctx, m.adm, 'en');
    const anglais = lignesDe(await lire());
    expect(anglais[0]).toBe('Resource;Team;Week;Status;Project;Activity;Day;Work;Charge code');
    expect(anglais.length).toBe(francais.length);
    const STATUTS: Record<string, string> = {
      Brouillon: 'Draft',
      Soumise: 'Submitted',
      Validée: 'Approved',
      Rejetée: 'Rejected',
    };
    expect(anglais.slice(1)).toEqual(
      francais.slice(1).map((l) => {
        const c = l.split(';');
        if (c.length < 8) return l;
        c[0] = c[0]!.replace('(supprimé)', '(deleted)');
        c[3] = STATUTS[c[3]!]!;
        return c.join(';');
      }),
    );
    expect(anglais.join('\n')).toContain('Alice (deleted);');
  });
});

describe('Export des écarts en anglais (SPEC §8 point 12 e)', () => {
  const ctx = useTestApp(() => JOUR);
  const ENTETE =
    'Project;Item;Baseline work;Current work;Work variance (d);Work variance (%);Baseline end;Current end;End variance (working days)';

  it('LNG-13 : en-têtes et marques ; route dans la langue du compte', async () => {
    const vide = {
      charge_reference: null,
      charge_actuelle: null,
      ecart_charge: null,
      ecart_pourcent: null,
      fin_reference: '2027-01-20',
      fin_actuelle: null,
      ecart_fin: null,
    };
    const ecarts = {
      projets: [
        {
          projet_id: 1,
          code: 'P1',
          nom: 'Projet un',
          ...vide,
          charge_reference: 12.5,
          elements: [
            { element_id: 1, type: 'jalon', wbs: '3', nom: 'Livraison', etat: 'nouvelle', ...vide },
            { element_id: 2, type: 'activite', wbs: '4', nom: 'Doc', etat: 'retiree', ...vide },
          ],
        },
      ],
    } as unknown as Ecarts;
    expect(exporterEcarts(ecarts, EN)).toBe(
      fichier([
        ENTETE,
        'P1 · Projet un;Total;12,5;;;;2027/01/20;;',
        'P1 · Projet un;3 Livraison (milestone) (new);;;;;2027/01/20;;',
        'P1 · Projet un;4 Doc (removed);;;;;2027/01/20;;',
      ]),
    );
    const m = await creerMondeCouts(ctx);
    const v = await appel(ctx, m.admin).post(`/api/projets/${m.projet.id}/references`, {
      nom: 'Initiale',
    });
    expect(v.statusCode, v.body).toBe(201);
    const lire = async () =>
      lignesDe(
        (
          await appel(ctx, m.admin).get(
            `/api/ecarts/export?projet=${m.projet.id}&reference=${(v.json() as { id: number }).id}`,
          )
        ).body,
      )[0];
    expect(await lire()).toContain('Projet;Élément;Charge de référence');
    await parler(ctx, m.admin, 'en');
    expect(await lire()).toBe(ENTETE);
  });
});
