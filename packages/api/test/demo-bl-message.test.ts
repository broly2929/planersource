import { describe, expect, it } from 'vitest';
import { messageDemoBl } from '../src/demo/message-bl.js';

describe('Message du CLI demo:bl (D-368)', () => {
  it('DBL-17 : la ligne des bilans dit « Bilans », plus « Arrêtés »', () => {
    const texte = messageDemoBl('2027-03-17', { arretes: ['Bilan 2027-01', 'Bilan 2027-02'] });
    expect(texte).toContain('\nBilans : Bilan 2027-01, Bilan 2027-02\n');
    expect(texte).not.toContain('Arrêtés');
  });
});
