// Lot moteur-restes (D-521, SEC-171) : CPQ-4. Jours, périodes et poids préparés une fois par calendrier et par mois :
// mêmes tranches que l'ancien calcul, recopié ici comme référence.
import { describe, expect, it } from 'vitest';
import type { JourAbsence } from '../src/planning/absences.js';
import {
  anneePrevisionnelle,
  estOuvre,
  moisDecoupe,
  tranchesConges,
  type PeriodeConges,
  type TrancheConges,
} from '../src/planning/conges-previsionnels.js';

const EPSILON = 1e-6;

/** Ancien calcul (D-496), jours refaits à chaque appel. */
function reference(
  mois: string,
  charge: number,
  bascule: string | null,
  profil: PeriodeConges[],
  poids: (jour: string) => number,
  absences: JourAbsence[],
  capacite: number,
  travailles: number[],
  feries: Set<string>,
): TrancheConges[] {
  const posees = new Map<string, number>();
  const absents = new Map<string, number>();
  for (const a of absences) {
    absents.set(a.jour, (absents.get(a.jour) ?? 0) + (a.portion === 'journee' ? 2 : 1));
    if (a.motif !== 'conge' || !estOuvre(a.jour, travailles, feries)) continue;
    const part = a.portion === 'journee' ? 1 : 0.5;
    posees.set(a.jour, Math.min(1, (posees.get(a.jour) ?? 0) + part));
  }
  const fin = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5)), 0)).getUTCDate();
  const tranches: { debut: string; fin: string; periode: number; poids: number; c: number }[] = [];
  for (let n = 1; n <= fin; n += 1) {
    const jour = `${mois}-${String(n).padStart(2, '0')}`;
    if (bascule !== null && jour <= bascule) continue;
    const mj = jour.slice(5);
    const periode = profil.findIndex((p) => p.du <= mj && mj <= p.au);
    let x = tranches.at(-1);
    if (!x || x.periode !== periode) {
      x = { debut: jour, fin: jour, periode, poids: 0, c: 0 };
      tranches.push(x);
    }
    x.fin = jour;
    if (!estOuvre(jour, travailles, feries)) continue;
    x.poids += poids(jour) * (1 - (posees.get(jour) ?? 0));
    const demis = absents.get(jour) ?? 0;
    x.c += demis >= 2 ? 0 : demis === 1 ? Math.floor(capacite / 2) : capacite;
  }
  const total = tranches.reduce((s, x) => s + x.poids, 0);
  const parts = tranches.map((x) =>
    total > EPSILON ? Math.min(x.c, Math.floor((charge * x.poids) / total + EPSILON)) : 0,
  );
  const place = (i: number) => tranches[i]!.c - parts[i]!;
  const libre = tranches.reduce((s, _, i) => s + place(i), 0);
  let surplus = Math.min(libre, charge - parts.reduce((x, y) => x + y, 0));
  if (surplus > 0) {
    const places = tranches.map((_, i) => place(i));
    const aRepartir = surplus;
    places.forEach((p, i) => {
      const ajout = Math.floor((aRepartir * p) / libre);
      parts[i]! += ajout;
      surplus -= ajout;
    });
    for (let i = 0; i < parts.length && surplus > 0; i += 1) {
      const ajout = Math.min(surplus, place(i));
      parts[i]! += ajout;
      surplus -= ajout;
    }
  }
  return tranches.flatMap(({ debut, fin: f }, i) =>
    parts[i]! > 0 ? [{ debut, fin: f, charge: parts[i]! }] : [],
  );
}

describe('Tranches de congés préparées par mois (D-521, SEC-171)', () => {
  it('CPQ-4 : mêmes tranches que l’ancien calcul sur 400 cas', () => {
    let graine = 20261224;
    const tirer = (n: number): number => {
      graine = (graine * 1103515245 + 12345) % 2147483648;
      return Math.floor((graine / 2147483648) * n);
    };
    const jj = (n: number): string => String(n).padStart(2, '0');
    let nonVides = 0;
    for (let cas = 0; cas < 400; cas += 1) {
      const m = 1 + tirer(12);
      const mois = `2027-${jj(m)}`;
      const du = 1 + tirer(12);
      const profil: PeriodeConges[] = [
        { du: `${jj(m)}-${jj(du)}`, au: `${jj(m)}-${jj(du + tirer(8))}`, jours: 1 + tirer(10) },
        ...(tirer(2) ? [{ du: `${jj(m)}-22`, au: `${jj(m)}-26`, jours: 1 + tirer(5) }] : []),
      ];
      const bascule = tirer(3) === 0 ? `${mois}-${jj(1 + tirer(20))}` : null;
      const travailles = tirer(4) === 0 ? [1, 2, 4, 6] : [1, 2, 3, 4, 5];
      const feries = new Set(tirer(2) ? [`${mois}-${jj(1 + tirer(28))}`] : []);
      const absences: JourAbsence[] = Array.from({ length: tirer(6) }, () => ({
        ressource_id: 1,
        jour: `${mois}-${jj(1 + tirer(28))}`,
        portion: (['journee', 'matin', 'apres_midi'] as const)[tirer(3)]!,
        motif: (['conge', 'formation', 'autre'] as const)[tirer(3)]!,
      }));
      const capacite = [100, 80, 50, 25][tirer(4)]!;
      const forfait = 100 * tirer(40);
      const poids = anneePrevisionnelle(2027, bascule, travailles, feries, profil, forfait).profil!
        .poids;
      const charge = 1 + tirer(2500);
      const attendu = reference(
        mois,
        charge,
        bascule,
        profil,
        poids,
        absences,
        capacite,
        travailles,
        feries,
      );
      const prepare = moisDecoupe(mois, bascule, profil, poids, travailles, feries);
      expect(tranchesConges(prepare, charge, absences, capacite), `cas ${cas}`).toEqual(attendu);
      if (attendu.length > 0) nonVides += 1;
    }
    expect(nonVides).toBeGreaterThan(300);
  });
});
