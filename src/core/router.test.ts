import { describe, expect, it } from 'vitest';
import { parseRoute, routeFor } from './router';

describe('parseRoute', () => {
  it('riconosce ambiente e modulo', () => {
    expect(parseRoute('#/generale/calcolatore-percentuale', 'biblico')).toEqual({
      ambiente: 'generale',
      moduloId: 'calcolatore-percentuale'
    });
  });

  it('mantiene separato l’ambiente biblico', () => {
    expect(parseRoute('#/biblico', 'generale')).toEqual({
      ambiente: 'biblico',
      moduloId: ''
    });
  });

  it('accetta i collegamenti della prima versione', () => {
    expect(parseRoute('#/convertitore-markdown', 'biblico')).toEqual({
      ambiente: 'generale',
      moduloId: 'convertitore-markdown'
    });
  });

  it('usa l’ambiente predefinito senza hash', () => {
    expect(parseRoute('', 'biblico')).toEqual({ ambiente: 'biblico', moduloId: '' });
  });
});

describe('routeFor', () => {
  it('costruisce route distinte per ambiente', () => {
    expect(routeFor('generale')).toBe('#/generale');
    expect(routeFor('biblico')).toBe('#/biblico');
    expect(routeFor('generale', 'calcolatore-percentuale')).toBe(
      '#/generale/calcolatore-percentuale'
    );
  });
});
