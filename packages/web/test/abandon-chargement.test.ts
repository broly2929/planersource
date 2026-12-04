import { afterEach, describe, expect, it, vi } from 'vitest';
import { creerChargeur, type Resultat } from '../src/screens/projet/chargements.js';
import { api } from '../src/api.js';

/*
 * Lot abandon-chargement (D-331), contrat :
 *   screens/projet/chargements.ts : creerChargeur() → { lancer(lire, appliquer), abandonner(), modifier(): boolean }
 *     lancer(lire, appliquer) : un chargement ; `lire(signal)` rend la promesse de la lecture, `signal` est propre
 *       au chargement ; `appliquer` reçoit { statut: 'ok', donnees } ou { statut: 'erreur' } si la réponse s'applique ;
 *     abandonner() : abandonne (AbortController) les chargements en cours (nettoyage de l'effet) ;
 *     modifier() : mise à jour locale (D-209) : vrai si un chargement en cours devient périmé (relance à faire).
 *   api(chemin, { signal }) : le signal est transmis à fetch.
 * Règles : D-209 (réponse d'un chargement lancé avant `modifier` ignorée), D-311 (seul le dernier chargement lancé
 * s'applique), D-331 (un abandon n'est jamais appliqué : ni état « erreur », ni message).
 */

function lectureEnAttente<T>() {
  let signal!: AbortSignal;
  let resoudre!: (v: T) => void;
  let rejeter!: (e: unknown) => void;
  const lire = (s: AbortSignal) => {
    signal = s;
    return new Promise<T>((res, rej) => {
      resoudre = res;
      rejeter = rej;
      s.addEventListener('abort', () => rej(new DOMException('abandon', 'AbortError')));
    });
  };
  return {
    lire,
    signal: () => signal,
    resoudre: (v: T) => resoudre(v),
    rejeter: (e: unknown) => rejeter(e),
  };
}
const vider = () => new Promise((r) => setTimeout(r, 0));

describe('useListe : abandon du chargement (D-331)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ABL-1 : abandonner() abandonne le chargement en cours (signal abandonné) ; un chargement sans abandon garde son signal intact', () => {
    const c = creerChargeur();
    const l = lectureEnAttente<number>();
    c.lancer(l.lire, () => undefined);
    expect(l.signal().aborted).toBe(false);
    c.abandonner();
    expect(l.signal().aborted).toBe(true);
  });

  it('ABL-2 : un chargement abandonné n’applique rien : ni données, ni état « erreur »', async () => {
    const c = creerChargeur();
    const l = lectureEnAttente<number>();
    const appliques: Resultat<number>[] = [];
    c.lancer(l.lire, (e) => appliques.push(e));
    c.abandonner();
    await vider();
    expect(appliques).toEqual([]);
  });

  it('ABL-3 : un rejet AbortError venu de la lecture elle-même (signal non abandonné par nous) n’est pas appliqué', async () => {
    const c = creerChargeur();
    const l = lectureEnAttente<number>();
    const appliques: Resultat<number>[] = [];
    c.lancer(l.lire, (e) => appliques.push(e));
    l.rejeter(new DOMException('abandon', 'AbortError'));
    await vider();
    expect(appliques).toEqual([]);
  });

  it('ABL-4 : une vraie erreur de lecture s’applique en « erreur » ; une réponse s’applique en « ok »', async () => {
    const c = creerChargeur();
    const l1 = lectureEnAttente<number>();
    const appliques: Resultat<number>[] = [];
    c.lancer(l1.lire, (e) => appliques.push(e));
    l1.rejeter(new Error('HTTP 500'));
    await vider();
    expect(appliques).toEqual([{ statut: 'erreur' }]);
    const l2 = lectureEnAttente<number>();
    c.lancer(l2.lire, (e) => appliques.push(e));
    l2.resoudre(7);
    await vider();
    expect(appliques[1]).toEqual({ statut: 'ok', donnees: 7 });
  });

  it('ABL-5 : double montage (lancer, abandonner, lancer) : le premier est abandonné, seul le second s’applique', async () => {
    const c = creerChargeur();
    const l1 = lectureEnAttente<string>();
    const l2 = lectureEnAttente<string>();
    const appliques: Resultat<string>[] = [];
    c.lancer(l1.lire, (e) => appliques.push(e));
    c.abandonner();
    c.lancer(l2.lire, (e) => appliques.push(e));
    expect(l1.signal().aborted).toBe(true);
    expect(l2.signal().aborted).toBe(false);
    l2.resoudre('b');
    await vider();
    expect(appliques).toEqual([{ statut: 'ok', donnees: 'b' }]);
  });

  it('ABL-6 : D-311 gardé : deux chargements, réponses dans l’ordre inverse : seule la réponse du dernier lancé s’applique', async () => {
    const c = creerChargeur();
    const l1 = lectureEnAttente<string>();
    const l2 = lectureEnAttente<string>();
    const appliques: Resultat<string>[] = [];
    c.lancer(l1.lire, (e) => appliques.push(e));
    c.lancer(l2.lire, (e) => appliques.push(e));
    l2.resoudre('second');
    await vider();
    l1.resoudre('premier');
    await vider();
    expect(appliques).toEqual([{ statut: 'ok', donnees: 'second' }]);
  });

  it('ABL-7 : D-209 gardé : la réponse d’un chargement lancé avant modifier() est ignorée ; le chargement relancé s’applique', async () => {
    const c = creerChargeur();
    const l1 = lectureEnAttente<string>();
    const l2 = lectureEnAttente<string>();
    const appliques: Resultat<string>[] = [];
    c.lancer(l1.lire, (e) => appliques.push(e));
    expect(c.modifier()).toBe(true);
    c.lancer(l2.lire, (e) => appliques.push(e));
    l1.resoudre('périmé');
    await vider();
    expect(appliques).toEqual([]);
    l2.resoudre('relu');
    await vider();
    expect(appliques).toEqual([{ statut: 'ok', donnees: 'relu' }]);
    expect(c.modifier()).toBe(false);
  });

  it('ABL-8 : api() transmet le signal à fetch ; sans signal, l’appel est inchangé', async () => {
    const appels: (RequestInit | undefined)[] = [];
    vi.stubGlobal('fetch', async (_u: string, init?: RequestInit) => {
      appels.push(init);
      return new Response('{"a":1}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const ctrl = new AbortController();
    await api('/api/x', { signal: ctrl.signal });
    await api('/api/x');
    expect(appels[0]?.signal).toBe(ctrl.signal);
    expect(appels[1]?.signal).toBeUndefined();
    expect(appels[1]?.method).toBe('GET');
  });
});
