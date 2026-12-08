// Limiteur des tentatives de connexion (D-140 (3)) : module pur, sans dépendance, horloge injectée.
// Fenêtre fixe de 15 min ouverte au premier échec ; 5 échecs par (IP, identifiant), 50 par IP.

const FENETRE_MS = 15 * 60 * 1000;
const MAX_PAR_CLE = 5;
const MAX_PAR_IP = 50;
/** Purge des entrées périmées au plus une fois par minute, et non à chaque tentative (SEC-119, D-412 (6)). */
const PURGE_MS = 60 * 1000;

/**
 * Adresse seule, jamais un sous-réseau (D-412 (0)) : une adresse IPv6 est écrite sous sa forme canonique (minuscules,
 * zéros abrégés), pour que deux notations d'une même adresse comptent ensemble ; une IPv4 vue en IPv6
 * (`::ffff:a.b.c.d`) compte comme `a.b.c.d`. Toute autre valeur est gardée telle quelle.
 */
export function cleAdresse(ip: string): string {
  if (!ip.includes(':')) return ip;
  let canonique: string;
  try {
    canonique = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const v4 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonique);
  if (v4) {
    const haut = parseInt(v4[1]!, 16);
    const bas = parseInt(v4[2]!, 16);
    return `${haut >> 8}.${haut & 255}.${bas >> 8}.${bas & 255}`;
  }
  return canonique;
}

export interface Verdict {
  bloque: boolean;
  /** Secondes restantes avant la fin de la fenêtre, arrondi au-dessus (0 si libre). */
  retryAfter: number;
}

export interface Limiteur {
  /** Verdict pour une tentative ; ne crée aucune entrée. */
  verifier(ip: string, identifiant: string): Verdict;
  /** Compte un échec (sans effet sur une entrée déjà au maximum : la fenêtre n'est pas prolongée). */
  echec(ip: string, identifiant: string): void;
  /** Remet à zéro la clé (IP, identifiant) seulement. */
  succes(ip: string, identifiant: string): void;
  /**
   * Vrai à la première requête bloquée d'une adresse dans la fenêtre, faux ensuite : le blocage n'est journalisé
   * (et l'identifiant cherché en base) qu'une fois par fenêtre et par adresse (SEC-113, D-410 (6)).
   */
  premierBlocage(ip: string): boolean;
  /** Nombre d'entrées conservées (clés, IP et adresses signalées, SEC-119). */
  taille(): number;
}

interface Entree {
  debut: number;
  echecs: number;
}

export function creerLimiteur(maintenant: () => number): Limiteur {
  const parCle = new Map<string, Entree>();
  const parIp = new Map<string, Entree>();
  const signales = new Map<string, number>();
  const cle = (ip: string, identifiant: string) => `${ip}\u0000${identifiant}`;

  // Une entrée dont la fenêtre est finie compte comme absente, même avant la purge (fenêtre lue à chaque appel).
  const vivante = (e: Entree | undefined, t: number): Entree | undefined =>
    e && t - e.debut < FENETRE_MS ? e : undefined;
  const purger = (table: Map<string, Entree>, t: number) => {
    for (const [k, e] of table) if (t - e.debut >= FENETRE_MS) table.delete(k);
  };
  let dernierePurge = -Infinity;
  const purgerTout = (t: number) => {
    if (t - dernierePurge < PURGE_MS) return;
    dernierePurge = t;
    purger(parCle, t);
    purger(parIp, t);
    for (const [ip, debut] of signales) if (t - debut >= FENETRE_MS) signales.delete(ip);
  };
  const restant = (e: Entree | undefined, max: number, t: number): number => {
    const v = vivante(e, t);
    return v && v.echecs >= max ? Math.ceil((v.debut + FENETRE_MS - t) / 1000) : 0;
  };
  const compter = (table: Map<string, Entree>, k: string, max: number, t: number) => {
    const e = vivante(table.get(k), t);
    if (!e) table.set(k, { debut: t, echecs: 1 });
    else if (e.echecs < max) e.echecs += 1;
  };

  return {
    verifier(ipBrute, identifiant) {
      const ip = cleAdresse(ipBrute);
      const t = maintenant();
      purgerTout(t);
      const retryAfter = Math.max(
        restant(parCle.get(cle(ip, identifiant)), MAX_PAR_CLE, t),
        restant(parIp.get(ip), MAX_PAR_IP, t),
      );
      return { bloque: retryAfter > 0, retryAfter };
    },
    echec(ipBrute, identifiant) {
      const ip = cleAdresse(ipBrute);
      const t = maintenant();
      purgerTout(t);
      compter(parCle, cle(ip, identifiant), MAX_PAR_CLE, t);
      compter(parIp, ip, MAX_PAR_IP, t);
    },
    succes(ipBrute, identifiant) {
      parCle.delete(cle(cleAdresse(ipBrute), identifiant));
    },
    premierBlocage(ipBrute) {
      const ip = cleAdresse(ipBrute);
      const t = maintenant();
      purgerTout(t);
      const debut = signales.get(ip);
      if (debut !== undefined && t - debut < FENETRE_MS) return false;
      signales.set(ip, t);
      return true;
    },
    taille() {
      return parCle.size + parIp.size + signales.size;
    },
  };
}
