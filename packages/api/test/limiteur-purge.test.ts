// Lot rapidite-1 (D-412 (0), (6), SEC-119) : LMT-1 à LMT-3. Limiteur de connexion : purge au plus une fois par
// minute (et non à chaque tentative), adresses signalées comptées, blocage par adresse seule en IPv6.
import { beforeEach, describe, expect, it } from 'vitest';
import { creerLimiteur, type Limiteur } from '../src/auth/limiteur.js';

const MINUTE = 60 * 1000;
const QUINZE_MIN = 15 * MINUTE;

describe('Lot rapidite-1 : limiteur de connexion (D-412 (6), SEC-119)', () => {
  let t = 0;
  let lim: Limiteur;
  const t0 = 1_000_000;

  beforeEach(() => {
    t = t0;
    lim = creerLimiteur(() => t);
  });

  const echecs = (n: number, ip: string, id = 'a') => {
    for (let i = 0; i < n; i += 1) lim.echec(ip, id);
  };

  it('LMT-1 : purge au plus une fois par minute ; entrée périmée non purgée : ne bloque plus, compte dans taille()', () => {
    echecs(5, '10.0.0.1', 'a');
    t = t0 + 50 * 1000;
    echecs(5, '10.0.0.2', 'b');
    expect(lim.taille()).toBe(4);
    // 15 min après le premier échec : purge (la dernière date de t0) ; les entrées de 10.0.0.1 partent
    t = t0 + QUINZE_MIN;
    expect(lim.verifier('10.0.0.3', 'c').bloque).toBe(false);
    expect(lim.taille()).toBe(2);
    // 55 s plus tard : les entrées de 10.0.0.2 sont périmées (fenêtre finie à 15 min 50 s) mais pas encore purgées
    t = t0 + QUINZE_MIN + 55 * 1000;
    expect(lim.verifier('10.0.0.2', 'b')).toEqual({ bloque: false, retryAfter: 0 });
    expect(lim.taille()).toBe(2);
    // un échec sur une entrée périmée rouvre une fenêtre : 4 échecs ne bloquent pas
    echecs(4, '10.0.0.2', 'b');
    expect(lim.verifier('10.0.0.2', 'b').bloque).toBe(false);
    // une minute après la dernière purge : purge ; seules restent les entrées rouvertes
    t = t0 + QUINZE_MIN + MINUTE;
    expect(lim.verifier('10.0.0.3', 'c').bloque).toBe(false);
    expect(lim.taille()).toBe(2);
    t = t0 + 2 * QUINZE_MIN + 2 * MINUTE;
    lim.verifier('10.0.0.3', 'c');
    expect(lim.taille()).toBe(0);
  });

  it('LMT-2 : l’adresse signalée par premierBlocage compte dans taille() ; purgée avec les autres', () => {
    for (let i = 0; i < 50; i += 1) lim.echec('10.0.0.9', `id${i}`);
    expect(lim.taille()).toBe(51);
    expect(lim.premierBlocage('10.0.0.9')).toBe(true);
    expect(lim.taille()).toBe(52);
    expect(lim.premierBlocage('10.0.0.9')).toBe(false);
    expect(lim.taille()).toBe(52);
    t = t0 + QUINZE_MIN + MINUTE;
    lim.verifier('10.0.0.1', 'x');
    expect(lim.taille()).toBe(0);
  });

  it('LMT-3 : IPv6 par adresse seule, jamais par /64 ; notations d’une même adresse confondues', () => {
    for (let i = 0; i < 50; i += 1) lim.echec('2001:db8::1', `id${i}`);
    expect(lim.verifier('2001:db8::1', 'z').bloque).toBe(true);
    // même sous-réseau /64, autre adresse : libre
    expect(lim.verifier('2001:db8::2', 'z').bloque).toBe(false);
    expect(lim.verifier('2001:db8:0:0:1::1', 'z').bloque).toBe(false);
    // même adresse, autre notation : bloquée
    expect(lim.verifier('2001:0db8:0:0::1', 'z').bloque).toBe(true);
    expect(lim.verifier('2001:DB8::1', 'z').bloque).toBe(true);
    // clé (adresse, identifiant) : notation confondue aussi
    echecs(5, '2001:db8::5', 'a');
    expect(lim.verifier('2001:0db8::0005', 'a').bloque).toBe(true);
    // IPv4 vue en IPv6 (::ffff:a.b.c.d) : même adresse que a.b.c.d
    for (let i = 0; i < 50; i += 1) lim.echec('192.0.2.1', `id${i}`);
    expect(lim.verifier('::ffff:192.0.2.1', 'z').bloque).toBe(true);
    expect(lim.premierBlocage('::ffff:192.0.2.1')).toBe(true);
    expect(lim.premierBlocage('192.0.2.1')).toBe(false);
  });
});
