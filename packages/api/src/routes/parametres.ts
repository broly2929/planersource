import { createHash } from 'node:crypto';
import {
  CLES_LIBELLES,
  estCouleursParDefaut,
  LIBELLES_DEFAUT,
  libellesEffectifs,
  MONNAIES,
  normaliserLibelle,
  normaliserCouleurs,
  verifierCouleurs,
  verifierLibelles,
  type Couleurs,
  type LibellesPropres,
} from '@planersource/engine';
import type { FastifyError, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { loadUser, type SessionsOrigine } from '../auth/session.js';
import { transaction } from '../db/transaction.js';
import { gererErreur } from '../journal.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { LANGUES } from '../langue/index.js';
import {
  adresseLogo,
  COLONNES_PARAMETRES,
  etatDeLigne,
  libellesDeEtat,
  typeParSignature,
  versionLogo,
  type EtatParametres,
  type VarianteLogo,
} from '../parametres/cache.js';
import { enregistrer } from '../planning/historique.js';
import { CHANGEMENT_MOT_DE_PASSE_REQUIS, doitChangerMotDePasse, requireAdmin } from './acces.js';

// Paramètres de l'instance (SPEC §8 « Paramètres (param, D-374) » points 0 à 5, lot param-1, D-376).
// Ordre des refus : 401, 403, 400, 422 ; un refus n'écrit rien, historique et cache compris.

const INVALIDE = { erreur: 'Données invalides' };
const INTROUVABLE = { erreur: 'Introuvable' };
/** Limite de corps des seules routes PUT du logo : 500 Ko (point 3). */
export const LIMITE_LOGO = 512_000;

const longueur = (s: string): number => Array.from(s).length;

const nomOrganisation = z
  .string()
  .refine((s) => !/[\r\n]/.test(s))
  .transform((s) => s.trim())
  .refine((s) => longueur(s) >= 1 && longueur(s) <= 80)
  .nullable();
const bandeauTexte = z
  .string()
  .refine((s) => !/[\r\n]/.test(s))
  .transform((s) => s.trim())
  .refine((s) => longueur(s) >= 1 && longueur(s) <= 150)
  .nullable();
const hexa = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const couleurs = z
  .strictObject({
    barre_laterale: hexa,
    barre_active: hexa,
    bandeau_titre: hexa,
    accent: hexa,
    barres_gantt: hexa,
    lignes_groupe: hexa,
    // Teinte du centre (param-4) : facultative ; null est rangé comme une clé absente.
    teinte_centre: hexa.nullable().optional(),
  })
  .transform((c): Couleurs => {
    const { teinte_centre: teinte, ...zones } = c;
    return normaliserCouleurs(teinte ? { ...zones, teinte_centre: teinte } : zones);
  })
  .nullable();
// Libellés renommables (point 10) : texte sans CR, LF ni NUL, rogné, 1 à 40 points de code ; `null` rétablit le défaut.
const libelle = z
  .string()
  .transform((s) => normaliserLibelle(s))
  .refine((s): s is string => s !== null);
const libelles = z
  .strictObject({
    realise: libelle.nullable().optional(),
    reste: libelle.nullable().optional(),
    code_imputation: libelle.nullable().optional(),
    terminaison: libelle.nullable().optional(),
  })
  .nullable();

/** Libellés propres après un `PATCH` : fusion clé par clé ; un libellé égal à son défaut est rangé comme absent. */
function fusionnerLibelles(
  avant: LibellesPropres | null,
  demande: NonNullable<z.infer<typeof libelles>> | null,
): LibellesPropres | null {
  if (demande === null) return null;
  const propres: LibellesPropres = { ...avant };
  for (const cle of CLES_LIBELLES) {
    const v: string | null | undefined = demande[cle];
    if (v === undefined) continue;
    if (v === null || v === LIBELLES_DEFAUT[cle]) delete propres[cle];
    else propres[cle] = v;
  }
  return Object.keys(propres).length === 0 ? null : propres;
}

const modification = z
  .strictObject({
    nom_organisation: nomOrganisation,
    monnaie: z.enum(MONNAIES),
    bandeau_texte: bandeauTexte,
    bandeau_fin: z.iso.date().nullable(),
    couleurs,
    libelles,
    // Début de l'exercice fiscal (point 11 c) : mois entier de 1 à 12.
    exercice_debut: z.number().int().min(1).max(12),
    // Langue par défaut de l'instance (point 12 c).
    langue: z.enum(LANGUES),
  })
  .partial()
  .refine((o) => Object.values(o).some((v) => v !== undefined));

/** Corps de `GET /api/parametres` (administrateur) ; le bandeau est rendu même expiré. */
function corpsAdmin(e: EtatParametres) {
  return {
    nom_organisation: e.nom_organisation,
    monnaie: e.monnaie,
    bandeau_texte: e.bandeau_texte,
    bandeau_fin: e.bandeau_fin,
    logo: {
      clair: adresseLogo('clair', e.logo.clair),
      sombre: adresseLogo('sombre', e.logo.sombre),
    },
    couleurs: e.couleurs,
    libelles: libellesDeEtat(e),
    exercice_debut: e.exercice_debut,
    langue: e.langue,
  };
}

/** Corps de `GET /api/parametres/public` : aucune donnée sensible ; bandeau nul s'il est vide ou expiré. */
function corpsPublic(e: EtatParametres, jour: string) {
  const visible = e.bandeau_texte !== null && (e.bandeau_fin === null || e.bandeau_fin >= jour);
  return {
    nom_organisation: e.nom_organisation,
    monnaie: e.monnaie,
    bandeau: visible ? { texte: e.bandeau_texte, fin: e.bandeau_fin } : null,
    logo: {
      clair: adresseLogo('clair', e.logo.clair),
      sombre: adresseLogo('sombre', e.logo.sombre),
    },
    couleurs: e.couleurs,
    libelles: libellesDeEtat(e),
    exercice_debut: e.exercice_debut,
    langue: e.langue,
  };
}

/** Objet historisé : les logos sont représentés par leur version, jamais par le fichier. */
function pourHistorique(e: EtatParametres) {
  return {
    id: 1,
    nom_organisation: e.nom_organisation,
    monnaie: e.monnaie,
    bandeau_texte: e.bandeau_texte,
    bandeau_fin: e.bandeau_fin,
    logo_clair: e.logo.clair?.version ?? null,
    logo_sombre: e.logo.sombre?.version ?? null,
    couleurs: e.couleurs,
    libelles: e.libelles,
    exercice_debut: e.exercice_debut,
    langue: e.langue,
  };
}

export function parametresRoutes(
  app: FastifyInstance,
  { pool, aujourdhui }: AppDeps,
  sessionsOrigine: SessionsOrigine,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  const cache = app.parametres;

  /**
   * Écriture : ligne verrouillée, état « avant » lu, `ecrire` modifie, historique dans la même transaction ;
   * le cache n'est invalidé qu'après la validation. `ecrire` renvoie un refus (rien n'est alors écrit) ou null.
   */
  async function ecrire<R>(
    utilisateurId: number,
    appliquer: (
      avant: EtatParametres,
      db: Parameters<Parameters<typeof transaction>[1]>[0],
    ) => Promise<R | null>,
  ): Promise<{ refus: R } | { etat: EtatParametres }> {
    const resultat = await transaction(pool, async (db) => {
      const { rows } = await db.query(
        `SELECT ${COLONNES_PARAMETRES} FROM parametres WHERE id = 1 FOR UPDATE`,
      );
      const avant = etatDeLigne(rows[0]);
      const refus = await appliquer(avant, db);
      if (refus !== null) return { refus };
      const { rows: apresRows } = await db.query(
        `SELECT ${COLONNES_PARAMETRES} FROM parametres WHERE id = 1`,
      );
      const apres = etatDeLigne(apresRows[0]);
      await enregistrer(db, {
        utilisateurId,
        entite: 'parametres',
        avant: pourHistorique(avant),
        apres: pourHistorique(apres),
      });
      return { etat: apres };
    });
    if ('etat' in resultat) cache.invalider();
    return resultat;
  }

  // Lecture publique (écran de connexion compris) : sans authentification, n'écrit rien, no-cache et ETag.
  let memo: { etat: EtatParametres; jour: string; corps: string; etag: string } | null = null;
  app.get('/api/parametres/public', async (request, reply) => {
    const etat = await cache.lire();
    const jour = jourDuServeur();
    if (!memo || memo.etat !== etat || memo.jour !== jour) {
      const corps = JSON.stringify(corpsPublic(etat, jour));
      const etag = `"${createHash('sha256').update(corps).digest('hex').slice(0, 32)}"`;
      memo = { etat, jour, corps, etag };
    }
    reply.header('Cache-Control', 'no-cache').header('ETag', memo.etag);
    const recus = String(request.headers['if-none-match'] ?? '')
      .split(',')
      .map((s) => s.trim().replace(/^W\//, ''));
    if (recus.includes(memo.etag)) return reply.code(304).send();
    return reply.type('application/json; charset=utf-8').send(memo.corps);
  });

  app.get('/api/parametres', { preHandler: requireAdmin }, async () =>
    corpsAdmin(await cache.lire()),
  );

  app.patch('/api/parametres', { preHandler: requireAdmin }, async (request, reply) => {
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    const d = body.data;
    // Couleurs (point 6) : « PlanerSource » (valeurs du défaut) est enregistré comme null ; sinon les règles de
    // contraste, première violée dans l'ordre texte, accent, barres, centre : 422, rien d'écrit.
    if (d.couleurs) {
      if (estCouleursParDefaut(d.couleurs)) d.couleurs = null;
      else {
        const echec = verifierCouleurs(d.couleurs);
        if (echec) {
          return reply.code(422).send({
            erreur: 'Contraste insuffisant',
            code: echec.code,
            zone: echec.zone,
            // Teinte du centre : le rôle du fond dérivé en faute (le rôle du texte n'est pas renvoyé).
            ...(echec.code === 'contraste_centre' ? { sur: echec.sur } : {}),
          });
        }
      }
    }
    const r = await ecrire<'libelles_doublon'>(request.user!.id, async (avant, db) => {
      // Libellés : fusion avec les libellés propres lus sous verrou ; deux libellés effectifs égaux sans la casse :
      // refus 422, rien n'est écrit (transaction annulée, cache intact).
      if (d.libelles !== undefined) {
        const propres = fusionnerLibelles(avant.libelles, d.libelles);
        if (verifierLibelles(libellesEffectifs(propres))) return 'libelles_doublon';
        (d as { libelles?: LibellesPropres | null }).libelles = propres;
      }
      const champs = Object.entries(d).filter(([, v]) => v !== undefined);
      const affectations = champs.map(([cle], i) => `${cle} = $${i + 1}`).join(', ');
      await db.query(
        `UPDATE parametres SET ${affectations} WHERE id = 1`,
        champs.map(([, v]) => v),
      );
      return null;
    });
    if ('refus' in r) {
      return reply.code(422).send({ erreur: 'Libellés en double', code: 'libelles_doublon' });
    }
    return 'etat' in r ? corpsAdmin(r.etat) : reply.code(400).send(INVALIDE);
  });

  // Lecture d'un logo : sans authentification, servie du cache, adresse versionnée.
  app.get<{ Params: { variante: string }; Querystring: { v?: string } }>(
    '/api/parametres/logo/:variante',
    async (request, reply) => {
      const variante = request.params.variante;
      if (variante !== 'clair' && variante !== 'sombre') return reply.code(404).send(INTROUVABLE);
      const logo = (await cache.lire()).logo[variante];
      if (!logo || request.query.v !== logo.version) return reply.code(404).send(INTROUVABLE);
      return reply
        .header('Content-Type', logo.type)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'public, max-age=31536000, immutable')
        .send(logo.octets);
    },
  );

  const retirer =
    (variante: VarianteLogo | 'les deux') => async (request: { user: { id: number } | null }) => {
      const r = await ecrire<never>(request.user!.id, async (_avant, db) => {
        await db.query(
          variante === 'sombre'
            ? 'UPDATE parametres SET logo_sombre = NULL, logo_sombre_type = NULL, logo_sombre_version = NULL WHERE id = 1'
            : `UPDATE parametres SET logo_clair = NULL, logo_clair_type = NULL, logo_clair_version = NULL,
                                   logo_sombre = NULL, logo_sombre_type = NULL, logo_sombre_version = NULL WHERE id = 1`,
        );
        return null;
      });
      return corpsAdmin((r as { etat: EtatParametres }).etat);
    };
  app.delete('/api/parametres/logo/sombre', { preHandler: requireAdmin }, retirer('sombre'));
  app.delete('/api/parametres/logo', { preHandler: requireAdmin }, retirer('les deux'));

  // Envoi d'un logo : octets bruts (`application/octet-stream`), sans dépendance d'envoi. Le parseur et la limite de
  // corps (500 Ko) sont ceux de ce plugin seulement : aucune autre route n'est touchée.
  app.register(async (envoi) => {
    // Session et rôle avant toute lecture du corps (SPEC §8 point 2, D-377 (0)) : l'anonyme reçoit 401 et le non
    // administrateur 403 sans que 500 Ko soient tamponnés ni le type du corps examiné (413 et 415 viennent après).
    envoi.addHook('onRequest', async (request, reply) => {
      request.user = await loadUser(pool, request, sessionsOrigine);
      await requireAdmin(request, reply);
      // Administrateur au mot de passe à changer : 403 avant le corps, comme le contrôle commun (SEC-101, D-407).
      if (!reply.sent && doitChangerMotDePasse(request)) {
        return reply.code(403).send(CHANGEMENT_MOT_DE_PASSE_REQUIS);
      }
    });
    envoi.addContentTypeParser(
      'application/octet-stream',
      { parseAs: 'buffer', bodyLimit: LIMITE_LOGO },
      (_request, corps, done) => done(null, corps),
    );
    envoi.setErrorHandler((erreur, request, reply) => {
      if ((erreur as { code?: string }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
        return reply.code(413).send({ erreur: 'Fichier trop volumineux', code: 'logo_trop_lourd' });
      }
      return gererErreur(erreur as FastifyError, request, reply);
    });
    for (const variante of ['clair', 'sombre'] as const) {
      envoi.put(
        `/api/parametres/logo/${variante}`,
        { preHandler: requireAdmin, bodyLimit: LIMITE_LOGO },
        async (request, reply) => {
          const octets = request.body;
          if (!Buffer.isBuffer(octets) || octets.length === 0)
            return reply.code(400).send(INVALIDE);
          const type = typeParSignature(octets);
          if (!type) {
            return reply.code(422).send({ erreur: 'Format de logo refusé', code: 'logo_format' });
          }
          const logo = { octets, type, version: versionLogo(octets) };
          const r = await ecrire<'clair_requis'>(request.user!.id, async (avant, db) => {
            if (variante === 'sombre' && !avant.logo.clair) return 'clair_requis';
            await db.query(
              `UPDATE parametres SET logo_${variante} = $1, logo_${variante}_type = $2, logo_${variante}_version = $3
                WHERE id = 1`,
              [logo.octets, logo.type, logo.version],
            );
            return null;
          });
          if ('refus' in r) {
            return reply.code(422).send({ erreur: 'Logo clair requis', code: 'logo_clair_requis' });
          }
          return corpsAdmin(r.etat);
        },
      );
    }
  });
}
