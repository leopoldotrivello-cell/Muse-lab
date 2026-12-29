import { describe, expect, it } from 'vitest';
import { findModule, modulesForEnvironment } from './registry';

describe('registro moduli', () => {
  it('mostra gli strumenti esistenti soltanto nell’ambiente Generale', () => {
    expect(modulesForEnvironment('generale').map((modulo) => modulo.id)).toEqual([
      'calcolatore-percentuale',
      'convertitore-markdown'
    ]);
    expect(modulesForEnvironment('biblico')).toEqual([]);
  });

  it('non trova un modulo generale cercandolo nell’ambiente Biblico', () => {
    expect(findModule('generale', 'calcolatore-percentuale')?.nome).toBe(
      'Calcolatore percentuale'
    );
    expect(findModule('biblico', 'calcolatore-percentuale')).toBeUndefined();
  });
});
