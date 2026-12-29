import { isAmbiente } from './environment';
import type { Backup, Preferences } from './types';

const KEY = 'muse-lab-preferenze-v1';

export const defaultPreferences: Preferences = {
  tema: 'chiaro',
  ultimoModulo: '',
  ambiente: 'generale'
};

function normalizePreferences(value: unknown): Preferences {
  if (!value || typeof value !== 'object') return { ...defaultPreferences };

  const candidate = value as Partial<Preferences>;
  return {
    tema: candidate.tema === 'scuro' ? 'scuro' : 'chiaro',
    ultimoModulo: typeof candidate.ultimoModulo === 'string' ? candidate.ultimoModulo : '',
    ambiente: isAmbiente(candidate.ambiente) ? candidate.ambiente : 'generale'
  };
}

export function loadPreferences(): Preferences {
  try {
    return normalizePreferences(JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch {
    return { ...defaultPreferences };
  }
}

export function savePreferences(preferences: Preferences): void {
  localStorage.setItem(KEY, JSON.stringify(normalizePreferences(preferences)));
}

export function makeBackup(preferences: Preferences): Backup {
  return {
    app: 'MUSE LAB',
    versione: 1,
    esportatoIl: new Date().toISOString(),
    preferenze: normalizePreferences(preferences)
  };
}

export function parseBackup(text: string): Preferences {
  const data = JSON.parse(text) as Partial<Backup>;
  if (data.app !== 'MUSE LAB' || data.versione !== 1 || !data.preferenze) {
    throw new Error('Backup non valido');
  }
  return normalizePreferences(data.preferenze);
}
