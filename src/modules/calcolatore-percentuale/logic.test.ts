import { describe, expect, it } from 'vitest';
import { percentuale, variazione } from './logic';

describe('calcolatore percentuale', () => {
  it('calcola la percentuale di un valore', () => {
    expect(percentuale(100, 20)).toBe(20);
  });

  it('calcola la variazione percentuale', () => {
    expect(variazione(80, 100)).toBe(25);
  });
});
