import type { Component } from 'svelte';
export interface ModuleManifest { id: string; nome: string; descrizione: string; categoria: string; icona: string; versione: string; offline: boolean; component: Component; }
export interface Preferences { tema: 'chiaro'|'scuro'; ultimoModulo: string; }
export interface Backup { app: 'MUSE LAB'; versione: 1; esportatoIl: string; preferenze: Preferences; }
