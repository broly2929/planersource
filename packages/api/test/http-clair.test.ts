// Lot securite-3 (D-371), SEC-4 : avertissement HTTP en clair en production ; modèle .env inchangé. HTC-1, HTC-2.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { avertissementsConfiguration } from '../src/config.js';

const MODELE = new URL('../../../.env.production.example', import.meta.url);

describe('HTTP en clair (SEC-4, D-371)', () => {
  it('HTC-1 : production et COOKIE_SECURE=0 → un avertissement ; sinon aucun', () => {
    const messages = avertissementsConfiguration({ NODE_ENV: 'production', COOKIE_SECURE: '0' });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('COOKIE_SECURE=0');
    expect(messages[0]).toContain('HTTPS');
    expect(avertissementsConfiguration({ NODE_ENV: 'production', COOKIE_SECURE: '1' })).toEqual([]);
    expect(avertissementsConfiguration({ NODE_ENV: 'production' })).toEqual([]);
    expect(avertissementsConfiguration({ NODE_ENV: 'development', COOKIE_SECURE: '0' })).toEqual(
      [],
    );
    expect(avertissementsConfiguration({ COOKIE_SECURE: '0' })).toEqual([]);
  });

  it('HTC-2-r1 : .env.production.example garde ses valeurs (commentaires seuls modifiables)', () => {
    const valeurs = readFileSync(MODELE, 'utf8')
      .split('\n')
      .filter((l) => /^[A-Z_]+=/.test(l));
    expect(valeurs).toEqual([
      'POSTGRES_DB=planersource',
      'POSTGRES_USER=planersource',
      'POSTGRES_PASSWORD=changezmoi',
      'SESSION_SECRET=changez-moi-au-moins-32-caracteres-aleatoires',
      'PORT=8080',
      'COOKIE_SECURE=0',
      'TRUST_PROXY=1',
    ]);
  });
});
