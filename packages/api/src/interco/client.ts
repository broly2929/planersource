import { lookup as resoudre } from 'node:dns';
import { request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { z } from 'zod';
import { MAX_ID } from '../planning/identifiant.js';
import { adresseIpRefusee } from './adresse.js';
import { VERSION_INTERCO } from './planning-v1.js';

/** Lecture d'une autre instance (SPEC §14 point 4, D-534) : HTTPS, sans redirection, bornée en temps et en taille. */

const DELAI_MS = 10_000;
const TAILLE_MAX = 5_000_000;
/** Bornes de toute la copie : elle est relue à chaque calcul et à chaque Gantt relié. */
const JALONS_MAX = 20_000;
const PROFONDEUR_MAX = 50;

const id = z.number().int().min(1).max(MAX_ID);
/**
 * Texte affichable et enregistrable : un caractère de contrôle devient une espace, un demi-caractère isolé est remplacé. Un
 * seul nom mal saisi chez la source ne doit pas rendre toute l'instance illisible.
 */
const texte = z
  .string()
  .max(500)
  .transform((s) =>
    s.replace(/\p{Surrogate}/gu, '\ufffd').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' '),
  );
/** Mêmes bornes que les dates saisies ici : au-delà, le calcul ne les accepterait pas. */
const jour = z.iso
  .date()
  .refine((d) => d >= '2000-01-01' && d <= '2099-12-31')
  .nullable();
const charge = z.number().min(0).max(1e9);
// Une clé inconnue est ignorée, jamais gardée : une source plus récente reste lisible.
const formeCopie = z.object({
  version: z.literal(VERSION_INTERCO),
  instance: texte.nullable(),
  lu_le: z.iso.datetime(),
  projets: z
    .array(
      z.object({
        id,
        code: texte,
        nom: texte,
        parent_id: id.nullable(),
        debut: jour,
        fin: jour,
        clos: z.boolean(),
        charge,
        reel: charge,
        reste: charge,
        jalons: z.array(z.object({ id, nom: texte, date: jour })).max(10_000),
      }),
    )
    .max(10_000),
});

export type CopieInstance = z.infer<typeof formeCopie>;

export type ErreurLecture =
  | 'adresse_refusee'
  | 'injoignable'
  | 'jeton_refuse'
  | 'version_inconnue'
  | 'reponse_invalide'
  | 'jeton_illisible';

export type Lecture = { ok: true; copie: CopieInstance } | { ok: false; erreur: ErreurLecture };

/** Lecteur d'une instance ; remplaçable par `AppDeps.lireInstance`, pour les tests seulement. */
export type LecteurInstance = (adresse: string, jeton: string) => Promise<Lecture>;

export interface OptionsLecture {
  delaiMs?: number;
  tailleMax?: number;
  /** Autorité de certification ajoutée, pour les tests ; sinon celles de Node (`NODE_EXTRA_CA_CERTS` compris). */
  ca?: string | undefined;
  /** Pour les tests seulement. */
  boucleLocale?: boolean;
}

class RefusLecture extends Error {
  constructor(readonly erreur: ErreurLecture) {
    super(erreur);
  }
}

/** Résolution contrôlée : la connexion se fait vers l'adresse vérifiée, jamais vers une seconde résolution. */
const resolutionControlee: LookupFunction = (hote, options, rappel) => {
  resoudre(hote, { ...options, all: true }, (err, adresses) => {
    const premiere = err ? undefined : adresses[0];
    if (err || !premiere) return rappel(err ?? new RefusLecture('injoignable'), '', 4);
    if (adresses.some((a) => adresseIpRefusee(a.address))) {
      return rappel(new RefusLecture('adresse_refusee'), '', 4);
    }
    if (options.all) return rappel(null, adresses);
    rappel(null, premiere.address, premiere.family);
  });
};

function telecharger(url: URL, jeton: string, o: OptionsLecture): Promise<string> {
  const hote = url.hostname.replace(/^\[|\]$/g, '');
  // une adresse IP écrite telle quelle ne passe pas par la résolution
  if (!o.boucleLocale && isIP(hote) !== 0 && adresseIpRefusee(hote)) {
    throw new RefusLecture('adresse_refusee');
  }
  return new Promise((ok, echec) => {
    const req = request(
      url,
      {
        agent: false,
        headers: { authorization: `Bearer ${jeton}`, accept: 'application/json' },
        signal: AbortSignal.timeout(o.delaiMs ?? DELAI_MS),
        ...(o.boucleLocale ? {} : { lookup: resolutionControlee }),
        ...(o.ca === undefined ? {} : { ca: o.ca }),
      },
      (res) => {
        const refuser = (erreur: ErreurLecture) => {
          echec(new RefusLecture(erreur));
          req.destroy();
        };
        const statut = res.statusCode ?? 0;
        if (statut === 401 || statut === 403) return refuser('jeton_refuse');
        if (statut === 404) return refuser('version_inconnue');
        if (statut === 429 || statut >= 500) return refuser('injoignable');
        if (statut !== 200) return refuser('reponse_invalide');
        const morceaux: Buffer[] = [];
        let taille = 0;
        res.on('data', (m: Buffer) => {
          taille += m.length;
          if (taille > (o.tailleMax ?? TAILLE_MAX)) return refuser('reponse_invalide');
          morceaux.push(m);
        });
        res.on('end', () => ok(Buffer.concat(morceaux).toString('utf8')));
        res.on('error', echec);
      },
    );
    req.on('error', echec);
    // changement de protocole : ni réponse ni erreur n'arriverait jamais
    req.on('upgrade', (_res, socket) => {
      socket.destroy();
      echec(new RefusLecture('reponse_invalide'));
    });
    req.end();
  });
}

/** Compté avant le contrôle de forme : celui-ci garderait une erreur par élément. */
function tropDeJalons(json: unknown): boolean {
  const projets = (json as { projets?: unknown } | null)?.projets;
  if (!Array.isArray(projets)) return false;
  let n = 0;
  for (const p of projets as ({ jalons?: unknown } | null)[]) {
    if (Array.isArray(p?.jalons)) n += p.jalons.length;
  }
  return n > JALONS_MAX;
}

/** Vrai si la parenté boucle ou dépasse la profondeur admise. */
function arbreRefuse(projets: CopieInstance['projets']): boolean {
  const parents = new Map(projets.map((p) => [p.id, p.parent_id]));
  return projets.some((p) => {
    let niveau = 0;
    for (let id: number | null | undefined = p.id; id != null && parents.has(id); niveau += 1) {
      if (niveau >= PROFONDEUR_MAX) return true;
      id = parents.get(id);
    }
    return false;
  });
}

function analyser(corps: string): Lecture {
  let json: unknown;
  try {
    json = JSON.parse(corps);
  } catch {
    return { ok: false, erreur: 'reponse_invalide' };
  }
  if (tropDeJalons(json)) return { ok: false, erreur: 'reponse_invalide' };
  const lu = formeCopie.safeParse(json);
  if (lu.success) {
    return arbreRefuse(lu.data.projets)
      ? { ok: false, erreur: 'reponse_invalide' }
      : { ok: true, copie: lu.data };
  }
  const version = (json as { version?: unknown } | null)?.version;
  const autre = typeof version === 'number' && version !== VERSION_INTERCO;
  return { ok: false, erreur: autre ? 'version_inconnue' : 'reponse_invalide' };
}

/** Ne lève jamais : tout échec est une `erreur`. */
export async function lireInstance(
  adresse: string,
  jeton: string,
  options: OptionsLecture = {},
): Promise<Lecture> {
  try {
    return analyser(await telecharger(new URL(`${adresse}/api/v1/planning`), jeton, options));
  } catch (err) {
    return { ok: false, erreur: err instanceof RefusLecture ? err.erreur : 'injoignable' };
  }
}
