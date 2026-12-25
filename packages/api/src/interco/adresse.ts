import { BlockList, isIP } from 'node:net';

/** Adresses d'une instance distante (SPEC §14 points 3 et 4, D-534). */

const LONGUEUR_MAX = 300;

/** `https://hôte[:port][/chemin]`, sans barre finale ; null si la forme est refusée. */
export function normaliserAdresse(brut: string): string | null {
  const texte = brut.trim();
  if (texte.length > LONGUEUR_MAX || !URL.canParse(texte)) return null;
  const url = new URL(texte);
  if (url.protocol !== 'https:' || url.hostname === '') return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Jamais jointes : boucle locale, lien local, non attribuées, multidiffusion, réservées, IPv4 cachées dans une IPv6. */
const REFUSEES = new BlockList();
for (const [reseau, prefixe] of [
  ['0.0.0.0', 8],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['100.100.100.200', 32], // service de métadonnées d'un hébergeur
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  REFUSEES.addSubnet(reseau, prefixe, 'ipv4');
}
for (const [reseau, prefixe] of [
  ['::', 96], // non attribuée, ::1 et anciennes formes compatibles IPv4
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2001::', 32],
  ['2002::', 16],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
  ['fd00:ec2::254', 128], // service de métadonnées d'un hébergeur
] as const) {
  REFUSEES.addSubnet(reseau, prefixe, 'ipv6');
}

/** Adresse IP qu'une lecture ne joint jamais ; les adresses privées d'un réseau interne sont permises. */
export function adresseIpRefusee(ip: string): boolean {
  const version = isIP(ip);
  if (version === 0) return true;
  if (version === 4) return REFUSEES.check(ip, 'ipv4');
  const canonique = new URL(`http://[${ip.split('%')[0]}]/`).hostname.slice(1, -1);
  // IPv4 vue en IPv6 : jugée comme l'IPv4
  const v4 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonique);
  if (v4) {
    const [haut, bas] = [parseInt(v4[1]!, 16), parseInt(v4[2]!, 16)];
    return REFUSEES.check(`${haut >> 8}.${haut & 255}.${bas >> 8}.${bas & 255}`, 'ipv4');
  }
  return REFUSEES.check(canonique, 'ipv6');
}
