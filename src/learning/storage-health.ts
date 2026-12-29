import type { Ambiente } from '../core/environment';
import type { LearningRepository } from './database';

export interface StorageHealth {
  persistenceSupported: boolean;
  persisted?: boolean;
  persistenceRequestResult?: boolean;
  usage?: number;
  quota?: number;
  usagePercent?: number;
  lastBackupAt?: string;
  backupAgeDays?: number;
  warnings: string[];
}

export async function requestPersistentStorage(): Promise<boolean | undefined> {
  if (!navigator.storage?.persist) return undefined;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function storageHealth(
  repository: LearningRepository,
  ambiente: Ambiente,
  requestPersistence = false
): Promise<StorageHealth> {
  const warnings: string[] = [];
  const persistenceSupported = Boolean(navigator.storage?.persisted);
  let persisted: boolean | undefined;
  let persistenceRequestResult: boolean | undefined;
  if (persistenceSupported) {
    try {
      persisted = await navigator.storage.persisted();
      if (!persisted && requestPersistence) {
        persistenceRequestResult = await requestPersistentStorage();
        persisted = await navigator.storage.persisted();
      }
    } catch {
      warnings.push('Impossibile leggere lo stato di persistenza dal browser.');
    }
  } else {
    warnings.push('Il browser non espone lo stato di persistenza: mantieni backup esportati aggiornati.');
  }
  if (persisted === false) {
    warnings.push('Archiviazione non marcata come persistente: il browser potrebbe rimuoverla in condizioni di spazio critico.');
  }

  let usage: number | undefined;
  let quota: number | undefined;
  let usagePercent: number | undefined;
  if (navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usage = estimate.usage;
      quota = estimate.quota;
      if (usage !== undefined && quota) usagePercent = Math.round((usage / quota) * 1000) / 10;
      if (usagePercent !== undefined && usagePercent >= 80) {
        warnings.push(`Stima spazio utilizzato elevata: ${usagePercent}%. Esporta un backup prima di importazioni grandi.`);
      }
    } catch {
      warnings.push('Stima dello spazio non disponibile; gli errori reali di scrittura restano gestiti separatamente.');
    }
  }

  const lastBackupAt = await repository.getSetting<string>(`lastBackup:${ambiente}`);
  const backupAgeDays = lastBackupAt
    ? Math.floor((Date.now() - Date.parse(lastBackupAt)) / 86_400_000)
    : undefined;
  if (!lastBackupAt) warnings.push('Nessun backup completo esportato per questo ambiente.');
  else if (backupAgeDays !== undefined && backupAgeDays >= 7) {
    warnings.push(`Ultimo backup di ${backupAgeDays} giorni fa: esportane uno aggiornato.`);
  }

  return {
    persistenceSupported,
    persisted,
    persistenceRequestResult,
    usage,
    quota,
    usagePercent,
    lastBackupAt,
    backupAgeDays,
    warnings
  };
}

export function formatBytes(value?: number): string {
  if (value === undefined) return 'non disponibile';
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(2)} GB`;
}
