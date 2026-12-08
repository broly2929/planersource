// Voie rapide D-411 : tests de droits manquants, sans changement de code de production.
// FSX-1 (SEC-77, D-342), PNM-1 et PNM-2 (SEC-82, D-343). Monde de SPEC §2 (droits, D-265).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import {
  clesProfondes,
  creerMondeDroits,
  INTERDIT,
  JOUR,
  lire,
  refusSansEffet,
  requete,
  S1,
  type MondeDroits,
} from './droits-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';

const GROUPE = 'GroupeSecretP';
const ENFANT = 'EnfantSecretP';

interface Parent {
  id: number;
  wbs: string;
  nom: string;
}

/** Ajoute sous P un groupe et une activité fille assignée à Alice, et du travail planifié dans S1. */
async function ajouterParentSousP(ctx: TestCtx, m: MondeDroits) {
  const groupe = await creerActivite(ctx, m.admin, m.p.id, { nom: GROUPE });
  const enfant = await creerActivite(ctx, m.admin, m.p.id, { nom: ENFANT, parent_id: groupe.id });
  const a = await creerAssignation(ctx, m.admin, enfant.id, m.alice.id, { charge_assignee: 4 });
  for (const [id, jour, charge] of [
    [a.id, '2027-01-07', 2],
    [m.aliceFp.id, '2027-01-05', 1],
    [m.aliceFq.id, '2027-01-08', 3],
  ] as const) {
    await ctx.pool.query(
      'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
      [id, jour, charge],
    );
  }
  return { groupe, enfant, a };
}

describe('Voie rapide D-411 : masquage des lignes et des parents hors portée', () => {
  const ctx = useTestApp(() => JOUR);

  it('FSX-1 : feuille d’autrui lue par un chef qui ne voit qu’une partie des lignes : rien d’un projet qu’il n’écrit pas (projet_nom, parents, planifie_semaine) ; base inchangée (SEC-77)', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    await ajouterParentSousP(ctx, m);
    const url = `/api/feuilles?semaine=${S1}&ressource_id=${m.alice.id}`;

    // Chef de Q : voit la ligne de Q seulement.
    const avant = await empreinte(ctx);
    const vueQ = await lire<{
      lignes: {
        projet_id: number;
        projet_nom: string;
        planifie_semaine: number;
        parents: unknown[];
      }[];
    }>(ctx, m.horsPortee, url);
    expect(vueQ.lignes.length).toBeGreaterThan(0);
    for (const l of vueQ.lignes) expect(l.projet_id).toBe(m.q.id);
    expect(vueQ.lignes[0]!.projet_nom).toBe('Projet Q');
    expect(vueQ.lignes[0]!.planifie_semaine).toBe(3);
    const texteQ = JSON.stringify(vueQ);
    for (const secret of ['Projet P', 'PDR', 'Feuille P', GROUPE, ENFANT])
      expect(texteQ, `chef de Q : ${secret}`).not.toContain(secret);
    expect(clesProfondes(vueQ).has('parents')).toBe(true);

    // Chef de P : voit les lignes de P seulement.
    const vueP = await lire<{
      lignes: {
        projet_id: number;
        activite_nom: string;
        planifie_semaine: number;
        parents: Parent[];
      }[];
    }>(ctx, m.chef, url);
    expect(vueP.lignes.length).toBeGreaterThan(0);
    for (const l of vueP.lignes) expect(l.projet_id).toBe(m.p.id);
    const fille = vueP.lignes.find((l) => l.activite_nom === ENFANT);
    expect(fille?.parents.map((p) => p.nom)).toEqual([GROUPE]);
    expect(fille?.planifie_semaine).toBe(2);
    const texteP = JSON.stringify(vueP);
    for (const secret of ['Projet Q', 'QDR', 'Feuille Q'])
      expect(texteP, `chef de P : ${secret}`).not.toContain(secret);

    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('PNM-1 : planning d’une ressource : parents des lignes limités au projet de la ligne pour le chef hors portée et le leader ; rôle ressource refusé (SEC-82)', async () => {
    const m = await creerMondeDroits(ctx);
    const { groupe, enfant } = await ajouterParentSousP(ctx, m);
    const url = `/api/ressources/${m.alice.id}/planning`;
    for (const qui of [m.horsPortee, m.leader!]) {
      const plan = await lire<{
        lignes: {
          projet: { id: number } | null;
          activite: { id: number; parents: Parent[] } | null;
        }[];
      }>(ctx, qui, url);
      const fille = plan.lignes.find((l) => l.activite?.id === enfant.id);
      expect(fille?.activite?.parents.map((p) => p.id)).toEqual([groupe.id]);
      for (const l of plan.lignes) {
        expect(l.projet, 'ligne masquée').not.toBeNull();
        const ids = l.activite!.parents.map((p) => p.id);
        if (ids.length === 0) continue;
        const { rows } = await ctx.pool.query<{ projet_id: number }>(
          'SELECT projet_id FROM element WHERE id = ANY($1::int[])',
          [ids],
        );
        for (const r of rows) expect(r.projet_id).toBe(l.projet!.id);
      }
    }
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.alice, 'GET', url),
      INTERDIT,
      'rôle ressource',
    );
  });

  it('PNM-2 : Pilotage avec mesures : parents des activités limités à leur projet pour le chef hors portée et le leader ; rôle ressource refusé (SEC-82)', async () => {
    const m = await creerMondeDroits(ctx);
    const { groupe, enfant } = await ajouterParentSousP(ctx, m);
    const url = '/api/charge?debut=2027-01&mesures=oui';
    for (const qui of [m.horsPortee, m.leader!]) {
      const plan = await lire<{
        activites: { element_id: number; projet_id: number; parents: Parent[] }[];
      }>(ctx, qui, url);
      const fille = plan.activites.find((a) => a.element_id === enfant.id);
      expect(fille?.parents.map((p) => p.id)).toEqual([groupe.id]);
      for (const a of plan.activites) {
        if (a.parents.length === 0) continue;
        const { rows } = await ctx.pool.query<{ projet_id: number }>(
          'SELECT projet_id FROM element WHERE id = ANY($1::int[])',
          [a.parents.map((p) => p.id)],
        );
        for (const r of rows) expect(r.projet_id).toBe(a.projet_id);
      }
    }
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.alice, 'GET', url),
      INTERDIT,
      'rôle ressource',
    );
  });
});
