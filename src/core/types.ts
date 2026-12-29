import type { Component } from 'svelte';
import type { Ambiente } from './environment';

export interface ModuleManifest {
  id: string;
  nome: string;
  descrizione: string;
  categoria: string;
  icona: string;
  versione: string;
  offline: boolean;
  ambiente: Ambiente;
  load: () => Promise<{ default: Component }>;
}

export interface Preferences {
  tema: 'chiaro' | 'scuro';
  ultimoModulo: string;
  ambiente: Ambiente;
}

export interface Backup {
  app: 'MUSE LAB';
  versione: 1;
  esportatoIl: string;
  preferenze: Preferences;
}
