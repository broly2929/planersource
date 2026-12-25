// Lot interco-2 (D-534) : ICO-6, ICO-7 et ICO-15. SPEC §14 points 3 et 4 : adresses et lecture HTTPS d'une autre instance.
// Serveur local en HTTPS, certificat fait pour le test ; la boucle locale n'est permise que par l'option du test.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adresseIpRefusee, normaliserAdresse } from '../src/interco/adresse.js';
import { lireInstance } from '../src/interco/client.js';

describe('Adresse d’une instance (SPEC §14 points 3 et 4)', () => {
  it('ICO-6 : formes acceptées et refusées ; adresses résolues refusées ou permises', () => {
    for (const [brut, attendu] of [
      ['https://planer.example.test', 'https://planer.example.test'],
      [' https://Planer.example.test/ ', 'https://planer.example.test'],
      ['https://10.1.2.3:8443/outils/planer/', 'https://10.1.2.3:8443/outils/planer'],
    ]) {
      expect(normaliserAdresse(brut!), brut).toBe(attendu);
    }
    for (const brut of [
      '',
      'planer.example.test',
      'http://planer.example.test',
      'ftp://planer.example.test',
      'https://moi:secret@planer.example.test',
      'https://planer.example.test/?a=1',
      'https://planer.example.test/#a',
      'https://',
      `https://${'a'.repeat(500)}.test`,
    ]) {
      expect(normaliserAdresse(brut), brut).toBeNull();
    }
    for (const ip of [
      '127.0.0.1',
      '127.9.9.9',
      '0.0.0.0',
      '169.254.169.254',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:a9fe:a9fe',
      '64:ff9b::7f00:1',
      '64:ff9b:1::7f00:1',
      '2001::7f00:1',
      'fec0::1',
      '100.100.100.200',
      'pas une adresse',
    ]) {
      expect(adresseIpRefusee(ip), ip).toBe(true);
    }
    for (const ip of [
      '10.1.2.3',
      '100.64.0.1',
      '192.168.1.10',
      '172.16.0.1',
      '93.184.216.34',
      '2001:db8::1',
    ]) {
      expect(adresseIpRefusee(ip), ip).toBe(false);
    }
  });
});

const COPIE = {
  version: 1,
  instance: 'Site A',
  lu_le: '2027-01-15T02:00:00.000Z',
  projets: [
    {
      id: 1,
      code: 'SRC',
      nom: 'Socle',
      parent_id: null,
      debut: '2027-01-04',
      fin: null,
      clos: false,
      charge: 5,
      reel: 2,
      reste: 3,
      jalons: [{ id: 7, nom: 'Livraison', date: '2027-02-10' }],
    },
  ],
};

describe('Lecture HTTPS (SPEC §14 point 4)', () => {
  let dossier: string;
  let serveur: Server;
  let ca: string;
  let repondre: (req: IncomingMessage, res: ServerResponse) => void;
  beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), 'ps-interco-'));
    const [cle, certificat] = [join(dossier, 'cle.pem'), join(dossier, 'cert.pem')];
    execFileSync(
      'openssl',
      `req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost -keyout ${cle} -out ${certificat}`.split(
        ' ',
      ),
      { stdio: 'ignore' },
    );
    ca = readFileSync(certificat, 'utf8');
    serveur = createServer({ key: readFileSync(cle), cert: ca }, (req, res) => repondre(req, res));
    await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
  });
  afterAll(async () => {
    serveur.closeAllConnections();
    await new Promise((ok) => serveur.close(ok));
    rmSync(dossier, { recursive: true });
  });
  const adresse = () => `https://localhost:${(serveur.address() as AddressInfo).port}`;
  const lire = (options = {}, chemin = '') =>
    lireInstance(`${adresse()}${chemin}`, 'psi_x', {
      ca,
      boucleLocale: true,
      delaiMs: 2000,
      ...options,
    });
  const envoyer =
    (statut: number, corps: string, entetes: Record<string, string> = {}) =>
    (_: IncomingMessage, res: ServerResponse) => {
      res.writeHead(statut, { 'content-type': 'application/json', ...entetes });
      res.end(corps);
    };

  it('ICO-7 : réponse lue ; certificat inconnu, redirection, 401, 404, trop grosse, trop lente, forme invalide, boucle locale', async () => {
    let vue: IncomingMessage | undefined;
    repondre = (req, res) => {
      vue = req;
      // clé inconnue : ignorée, jamais gardée
      envoyer(200, JSON.stringify({ ...COPIE, personne: 'Alice' }))(req, res);
    };
    expect(await lire({}, '/outils')).toEqual({ ok: true, copie: COPIE });
    expect(vue!.url).toBe('/outils/api/v1/planning');
    expect(vue!.headers.authorization).toBe('Bearer psi_x');
    expect(vue!.headers.cookie).toBeUndefined();

    const erreur = (e: string) => ({ ok: false, erreur: e });
    expect(await lire({ ca: undefined }), 'certificat').toEqual(erreur('injoignable'));
    expect(await lire({ boucleLocale: false }), 'boucle').toEqual(erreur('adresse_refusee'));
    const literale = adresse().replace('localhost', '127.0.0.1');
    expect(await lireInstance(literale, 'psi_x', { ca })).toEqual(erreur('adresse_refusee'));
    expect(await lireInstance(adresse().replace('localhost', '[::1]'), 'psi_x', { ca })).toEqual(
      erreur('adresse_refusee'),
    );

    let appels = 0;
    repondre = (req, res) => {
      appels += 1;
      envoyer(302, '', { location: '/ailleurs' })(req, res);
    };
    expect(await lire(), 'redirection').toEqual(erreur('reponse_invalide'));
    expect(appels).toBe(1);

    const complet = JSON.stringify(COPIE);
    for (const [libelle, statut, corps, attendu] of [
      ['401', 401, '{}', 'jeton_refuse'],
      ['403', 403, '{}', 'jeton_refuse'],
      ['404', 404, '{}', 'version_inconnue'],
      ['503', 503, '{}', 'injoignable'],
      ['version', 200, JSON.stringify({ ...COPIE, version: 2 }), 'version_inconnue'],
      ['html', 200, '<html>', 'reponse_invalide'],
      ['forme', 200, complet.replace('"SRC"', '12'), 'reponse_invalide'],
      ['date', 200, complet.replace('2027-02-10', '2027-02-30'), 'reponse_invalide'],
      ['date hors bornes', 200, complet.replace('2027-02-10', '2100-01-01'), 'reponse_invalide'],
      ['charge', 200, complet.replace('"reel":2', '"reel":-2'), 'reponse_invalide'],
    ] as const) {
      repondre = envoyer(statut, corps);
      expect(await lire(), libelle).toEqual(erreur(attendu));
    }
    repondre = envoyer(200, complet);
    expect(await lire({ tailleMax: 100 }), 'taille').toEqual(erreur('reponse_invalide'));
    // corps qui n'en finit pas : le délai couvre toute la lecture
    repondre = (_, res) => void res.writeHead(200).write('{');
    expect(await lire({ delaiMs: 200 }), 'délai').toEqual(erreur('injoignable'));
  });

  it('ICO-15 : source hostile ou maladroite : changement de protocole, caractères de contrôle, trop de jalons, arbre trop profond ou en boucle', async () => {
    const erreur = (e: string) => ({ ok: false, erreur: e });
    const avec = (projets: unknown[]) => JSON.stringify({ ...COPIE, projets });
    const [p] = COPIE.projets;
    // 101 : la lecture finit, sans attendre le délai
    repondre = (req) => {
      req.socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n',
      );
    };
    expect(await lire(), '101').toEqual(erreur('reponse_invalide'));

    // un nom mal formé ne rend pas l'instance illisible : espace à la place
    repondre = envoyer(200, avec([{ ...p, nom: 'Socle\tA\u0000', code: 'S\ud800' }]));
    expect(await lire(), 'texte').toMatchObject({
      ok: true,
      copie: { projets: [{ nom: 'Socle A ', code: 'S\ufffd' }] },
    });

    const jalons = Array.from({ length: 7_000 }, () => ({}));
    repondre = envoyer(200, avec([1, 2, 3].map((id) => ({ ...p, id, jalons }))));
    expect(await lire(), 'plus de 20 000 jalons').toEqual(erreur('reponse_invalide'));

    const chaine = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...p, id: i + 1, parent_id: i === 0 ? null : i }));
    repondre = envoyer(200, avec(chaine(50)));
    expect(await lire(), '50 niveaux').toMatchObject({ ok: true });
    repondre = envoyer(200, avec(chaine(51)));
    expect(await lire(), '51 niveaux').toEqual(erreur('reponse_invalide'));
    repondre = envoyer(200, avec([1, 2].map((id) => ({ ...p, id, parent_id: 3 - id }))));
    expect(await lire(), 'boucle').toEqual(erreur('reponse_invalide'));
  });
});
