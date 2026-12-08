// Voie rapide D-405 : « Rétablir l'organisation par défaut » (SPEC §8 point 3), ORG-1 à ORG-3.
// Contrat : `screens/retablir-organisation.ts` exporte
//   - `organisationARetablir({ nom_organisation, logo: { clair, sombre } })` → booléen ;
//   - `retablirOrganisation(appel, etat)` : `appel(chemin, { method, body? })` ; envoie `DELETE /api/parametres/logo`
//     (si un logo est envoyé), puis `PATCH /api/parametres` `{ nom_organisation: null }` (si un nom est posé).
import { describe, expect, it } from 'vitest';
import {
  organisationARetablir,
  retablirOrganisation,
} from '../src/screens/retablir-organisation.js';

const vide = { nom_organisation: null, logo: { clair: null, sombre: null } };
const logo = { clair: '/api/parametres/logo/clair?v=aaaaaaaaaaaaaaaa', sombre: null };

type Appel = [string, { method: string; body?: unknown }];
const enregistreur = (echec?: number) => {
  const appels: Appel[] = [];
  const appel = async (chemin: string, opts: { method: string; body?: unknown }) => {
    appels.push([chemin, opts]);
    if (echec === appels.length) throw new Error('refus');
    return undefined;
  };
  return { appels, appel };
};

describe('Rétablir l’organisation par défaut (D-405)', () => {
  it('ORG-1 : à rétablir si un nom ou un logo est envoyé, sinon non', () => {
    expect(organisationARetablir(vide)).toBe(false);
    expect(organisationARetablir({ ...vide, nom_organisation: 'Acme' })).toBe(true);
    expect(organisationARetablir({ ...vide, logo })).toBe(true);
    expect(organisationARetablir({ ...vide, logo: { clair: null, sombre: logo.clair } })).toBe(
      true,
    );
  });

  it('ORG-2 : logo puis nom, dans cet ordre ; chaque appel seulement s’il y a quelque chose à rétablir', async () => {
    const a = enregistreur();
    await retablirOrganisation(a.appel, { nom_organisation: 'Acme', logo });
    expect(a.appels).toEqual([
      ['/api/parametres/logo', { method: 'DELETE' }],
      ['/api/parametres', { method: 'PATCH', body: { nom_organisation: null } }],
    ]);
    const b = enregistreur();
    await retablirOrganisation(b.appel, { nom_organisation: 'Acme', logo: vide.logo });
    expect(b.appels).toEqual([
      ['/api/parametres', { method: 'PATCH', body: { nom_organisation: null } }],
    ]);
    const c = enregistreur();
    await retablirOrganisation(c.appel, { nom_organisation: null, logo });
    expect(c.appels).toEqual([['/api/parametres/logo', { method: 'DELETE' }]]);
  });

  it('ORG-3 : échec du premier appel : pas de second ; échec du second : erreur remontée', async () => {
    const a = enregistreur(1);
    await expect(retablirOrganisation(a.appel, { nom_organisation: 'Acme', logo })).rejects.toThrow(
      'refus',
    );
    expect(a.appels).toHaveLength(1);
    const b = enregistreur(2);
    await expect(retablirOrganisation(b.appel, { nom_organisation: 'Acme', logo })).rejects.toThrow(
      'refus',
    );
    expect(b.appels).toHaveLength(2);
  });
});
