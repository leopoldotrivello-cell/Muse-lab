import { isAmbiente, type Ambiente } from './environment';

export interface RouteState {
  ambiente: Ambiente;
  moduloId: string;
}

export function parseRoute(hash: string, ambientePredefinito: Ambiente): RouteState {
  const parti = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((parte) => decodeURIComponent(parte));

  if (parti.length === 0) {
    return { ambiente: ambientePredefinito, moduloId: '' };
  }

  if (isAmbiente(parti[0])) {
    return {
      ambiente: parti[0],
      moduloId: parti[1] ?? ''
    };
  }

  // Compatibilità con i collegamenti della prima versione: #/nome-modulo
  return {
    ambiente: 'generale',
    moduloId: parti[0]
  };
}

export function routeFor(ambiente: Ambiente, moduloId = ''): string {
  return moduloId
    ? `#/${ambiente}/${encodeURIComponent(moduloId)}`
    : `#/${ambiente}`;
}
