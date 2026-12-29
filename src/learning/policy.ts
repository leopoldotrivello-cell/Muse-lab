import type { Ambiente } from '../core/environment';
import type { Source } from './types';

export const dominiBibliciUfficiali = new Set(['jw.org', 'www.jw.org', 'wol.jw.org']);

export function parseUrl(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function isOfficialBiblicalUrl(value: string): boolean {
  const url = parseUrl(value);
  return Boolean(url && url.protocol === 'https:' && dominiBibliciUfficiali.has(url.hostname.toLowerCase()));
}

export function assertAmbiente(value: unknown): asserts value is Ambiente {
  if (value !== 'generale' && value !== 'biblico') {
    throw new Error('Operazione bloccata: ambiente non dichiarato o non valido.');
  }
}

export function assertEntityAmbiente(ambiente: Ambiente, entity: { ambiente?: unknown }): void {
  assertAmbiente(ambiente);
  if (entity.ambiente !== ambiente) {
    throw new Error(`Operazione bloccata: contenuto dell’ambiente ${String(entity.ambiente)} in ambiente ${ambiente}.`);
  }
}

export function validateSourcePolicy(
  ambiente: Ambiente,
  source: Pick<Source, 'url' | 'origine' | 'statoVerifica' | 'riferimento'>
): string[] {
  const errors: string[] = [];
  if (ambiente !== 'biblico') return errors;

  const official = isOfficialBiblicalUrl(source.url);
  if (source.origine === 'riferimento-ufficiale' && !official) {
    errors.push('Nell’ambiente Biblico un riferimento ufficiale deve provenire da JW.ORG o WOL tramite HTTPS.');
  }
  if (source.statoVerifica === 'verificata' && !official) {
    errors.push('Una fonte biblica esterna non può essere marcata verificata: deve restare in quarantena o da verificare.');
  }
  if (source.statoVerifica === 'verificata' && !source.riferimento.trim()) {
    errors.push('Per marcare verificata una fonte biblica serve un riferimento preciso da controllare nel contenuto ufficiale.');
  }
  return errors;
}

export function normalizeSourceForEnvironment<T extends Pick<Source, 'url' | 'origine' | 'statoVerifica'>>(
  ambiente: Ambiente,
  source: T
): T {
  if (ambiente === 'biblico' && source.url && !isOfficialBiblicalUrl(source.url)) {
    return {
      ...source,
      origine: source.origine === 'riferimento-ufficiale' ? 'elaborazione-ai' : source.origine,
      statoVerifica: 'quarantena'
    };
  }
  return source;
}

export const avvisoVerificaBiblica =
  'Il controllo del dominio conferma solo la provenienza JW.ORG/WOL. Non prova da solo che la citazione sostenga l’affermazione: riferimento e contenuto vanno controllati.';
