/**
 * Jours fériés pré-remplis par pays (D-444, SPEC §4 « Jours fériés pré-remplis par pays »). Fonctions pures : aucune
 * base, aucune horloge. Listes saisies à la main depuis les textes et annonces officiels (D-444 (ii)).
 */

export const PAYS = ['FR', 'SE', 'IN-KA', 'TH'] as const;
export type Pays = (typeof PAYS)[number];

export interface FeriePays {
  jour: string;
  libelle: string;
}

const deux = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;
const date = (annee: number, mois: number, jour: number) =>
  new Date(Date.UTC(annee, mois - 1, jour));
const decaler = (d: Date, jours: number) => new Date(d.getTime() + jours * 86_400_000);

/** Dimanche de Pâques, algorithme grégorien anonyme (Meeus, Jones, Butcher), domaine public. */
function paquesDate(annee: number): Date {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return date(annee, mois, jour);
}

/** Pâques de l'année, AAAA-MM-JJ. */
export const paques = (annee: number): string => iso(paquesDate(annee));

/** Premier jour de la semaine `jourSemaine` (0 = dimanche) dans [début, début + 6]. */
function jourDans(annee: number, mois: number, debut: number, jourSemaine: number): Date {
  const d = date(annee, mois, debut);
  return decaler(d, (jourSemaine - d.getUTCDay() + 7) % 7);
}

type Fixe = [string, string]; // JJ/MM, libellé

const fixes = (annee: number, liste: Fixe[]): FeriePays[] =>
  liste.map(([jjmm, libelle]) => ({
    jour: `${annee}-${jjmm.slice(3, 5)}-${jjmm.slice(0, 2)}`,
    libelle,
  }));

function france(annee: number): FeriePays[] {
  const p = paquesDate(annee);
  return [
    ...fixes(annee, [
      ['01/01', "Jour de l'an"],
      ['01/05', 'Fête du Travail'],
      ['08/05', 'Victoire 1945'],
      ['14/07', 'Fête nationale'],
      ['15/08', 'Assomption'],
      ['01/11', 'Toussaint'],
      ['11/11', 'Armistice 1918'],
      ['25/12', 'Noël'],
    ]),
    { jour: iso(decaler(p, 1)), libelle: 'Lundi de Pâques' },
    { jour: iso(decaler(p, 39)), libelle: 'Ascension' },
  ];
}

function suede(annee: number): FeriePays[] {
  const p = paquesDate(annee);
  return [
    ...fixes(annee, [
      ['01/01', "Jour de l'an"],
      ['06/01', 'Épiphanie'],
      ['01/05', 'Fête du Travail'],
      ['06/06', 'Fête nationale'],
      ['24/12', 'Veille de Noël'],
      ['25/12', 'Noël'],
      ['26/12', 'Lendemain de Noël'],
      ['31/12', 'Saint-Sylvestre'],
    ]),
    { jour: iso(decaler(p, -2)), libelle: 'Vendredi saint' },
    { jour: iso(p), libelle: 'Pâques' },
    { jour: iso(decaler(p, 1)), libelle: 'Lundi de Pâques' },
    { jour: iso(decaler(p, 39)), libelle: 'Ascension' },
    { jour: iso(decaler(p, 49)), libelle: 'Pentecôte' },
    { jour: iso(jourDans(annee, 6, 19, 5)), libelle: 'Veille de la Saint-Jean' },
    { jour: iso(jourDans(annee, 6, 20, 6)), libelle: 'Saint-Jean' },
    { jour: iso(jourDans(annee, 10, 31, 6)), libelle: 'Toussaint' },
  ];
}

/** Karnataka, jours fériés généraux (liste officielle 2027, D-444 (ii), (iii)). */
const IN_KA: Record<number, Fixe[]> = {
  2027: [
    ['15/01', 'Makara Sankranti'],
    ['26/01', 'Republic Day'],
    ['06/03', 'Maha Shivaratri'],
    ['10/03', 'Khutub-e-Ramzan'],
    ['26/03', 'Good Friday'],
    ['07/04', 'Ugadi'],
    ['14/04', 'Ambedkar Jayanti'],
    ['18/04', 'Mahaveera Jayanti'],
    ['01/05', 'May Day'],
    ['09/05', 'Basava Jayanti'],
    ['17/05', 'Bakrid'],
    ['16/06', 'Last day of Moharram'],
    ['15/08', 'Independence Day, Eid-Milad'],
    ['04/09', 'Varasiddhi Vinayaka Vrata'],
    ['29/09', 'Mahalaya Amavasya'],
    ['02/10', 'Gandhi Jayanti'],
    ['09/10', 'Mahanavami, Ayudha Pooja'],
    ['10/10', 'Vijayadashami'],
    ['15/10', 'Valmiki Jayanti'],
    ['28/10', 'Naraka Chaturdashi'],
    ['30/10', 'Deepavali'],
    ['01/11', 'Kannada Rajyotsava'],
    ['16/11', 'Kanakadasa Jayanti'],
    ['25/12', 'Christmas'],
  ],
};
const IN_KA_FIXES: Fixe[] = [
  ['26/01', 'Republic Day'],
  ['14/04', 'Ambedkar Jayanti'],
  ['01/05', 'May Day'],
  ['15/08', 'Independence Day'],
  ['02/10', 'Gandhi Jayanti'],
  ['01/11', 'Kannada Rajyotsava'],
  ['25/12', 'Christmas'],
];

/** Thaïlande, jours fériés publics annoncés, remplacements compris (2027, D-444 (iv)). */
const TH: Record<number, Fixe[]> = {
  2027: [
    ['01/01', "Jour de l'an"],
    ['21/02', 'Makha Bucha'],
    ['22/02', 'Makha Bucha (remplacement)'],
    ['06/04', 'Jour de Chakri'],
    ['13/04', 'Songkran'],
    ['14/04', 'Songkran'],
    ['15/04', 'Songkran'],
    ['01/05', 'Fête du Travail'],
    ['03/05', 'Fête du Travail (remplacement)'],
    ['04/05', 'Couronnement'],
    ['20/05', 'Visakha Bucha'],
    ['03/06', 'Anniversaire de la reine'],
    ['18/07', 'Asanha Bucha'],
    ['19/07', 'Khao Phansa'],
    ['28/07', 'Anniversaire du roi'],
    ['12/08', 'Fête des mères'],
    ['13/10', 'Mémorial du roi Bhumibol'],
    ['23/10', 'Jour de Chulalongkorn'],
    ['25/10', 'Jour de Chulalongkorn (remplacement)'],
    ['05/12', 'Fête des pères'],
    ['06/12', 'Fête des pères (remplacement)'],
    ['10/12', 'Jour de la Constitution'],
    ['31/12', 'Saint-Sylvestre'],
  ],
};
const TH_FIXES: Fixe[] = [
  ['01/01', "Jour de l'an"],
  ['06/04', 'Jour de Chakri'],
  ['13/04', 'Songkran'],
  ['14/04', 'Songkran'],
  ['15/04', 'Songkran'],
  ['01/05', 'Fête du Travail'],
  ['04/05', 'Couronnement'],
  ['03/06', 'Anniversaire de la reine'],
  ['28/07', 'Anniversaire du roi'],
  ['12/08', 'Fête des mères'],
  ['13/10', 'Mémorial du roi Bhumibol'],
  ['23/10', 'Jour de Chulalongkorn'],
  ['05/12', 'Fête des pères'],
  ['10/12', 'Jour de la Constitution'],
  ['31/12', 'Saint-Sylvestre'],
];

/** Jours fériés d'un pays pour une année, croissants ; `complet` faux si la liste annuelle manque. */
export function feriesDuPays(pays: Pays, annee: number): { feries: FeriePays[]; complet: boolean } {
  let feries: FeriePays[];
  let complet = true;
  if (pays === 'FR') feries = france(annee);
  else if (pays === 'SE') feries = suede(annee);
  else {
    const officielles = pays === 'IN-KA' ? IN_KA : TH;
    const liste = officielles[annee];
    complet = liste !== undefined;
    feries = fixes(annee, liste ?? (pays === 'IN-KA' ? IN_KA_FIXES : TH_FIXES));
  }
  // Deux fériés le même jour (Ascension un 1er mai) : une seule date, libellés joints dans l'ordre de la liste.
  const parJour = new Map<string, string>();
  for (const f of feries) {
    const deja = parJour.get(f.jour);
    parJour.set(f.jour, deja === undefined ? f.libelle : `${deja}, ${f.libelle}`);
  }
  return {
    feries: [...parJour]
      .map(([jour, libelle]) => ({ jour, libelle }))
      .sort((x, y) => x.jour.localeCompare(y.jour)),
    complet,
  };
}
