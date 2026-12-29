import { describe, expect, it } from 'vitest';
import { makeBackup, parseBackup } from './storage';

describe('backup preferenze', () => {
  it('conserva tema, ambiente e ultimo modulo', () => {
    const backup = makeBackup({
      tema: 'scuro',
      ambiente: 'biblico',
      ultimoModulo: 'convertitore-markdown'
    });

    expect(parseBackup(JSON.stringify(backup))).toEqual({
      tema: 'scuro',
      ambiente: 'biblico',
      ultimoModulo: 'convertitore-markdown'
    });
  });

  it('accetta un backup della prima versione senza ambiente', () => {
    const backupPrecedente = {
      app: 'MUSE LAB',
      versione: 1,
      esportatoIl: '2026-12-29T22:57:50.197Z',
      preferenze: {
        tema: 'chiaro',
        ultimoModulo: 'convertitore-markdown'
      }
    };

    expect(parseBackup(JSON.stringify(backupPrecedente))).toEqual({
      tema: 'chiaro',
      ambiente: 'generale',
      ultimoModulo: 'convertitore-markdown'
    });
  });

  it('normalizza valori non validi senza inventare un ambiente', () => {
    const backup = {
      app: 'MUSE LAB',
      versione: 1,
      preferenze: {
        tema: 'altro',
        ambiente: 'esterno',
        ultimoModulo: 42
      }
    };

    expect(parseBackup(JSON.stringify(backup))).toEqual({
      tema: 'chiaro',
      ambiente: 'generale',
      ultimoModulo: ''
    });
  });

  it('rifiuta file che non sono backup MUSE LAB', () => {
    expect(() => parseBackup('{"app":"ALTRO","versione":1,"preferenze":{}}')).toThrow(
      'Backup non valido'
    );
  });
});
