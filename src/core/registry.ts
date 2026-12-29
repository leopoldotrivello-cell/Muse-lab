import type { Ambiente } from './environment';
import type { ModuleManifest } from './types';

// Aggiungere un modulo: creare una cartella in src/modules e registrarla qui.
// Il componente viene caricato solo quando il modulo viene aperto.
export const modules: ModuleManifest[] = [
  {
    id: 'calcolatore-percentuale',
    nome: 'Calcolatore percentuale',
    descrizione: 'Percentuali e variazioni',
    categoria: 'Calcolatori',
    icona: '%',
    versione: '1.0.0',
    offline: true,
    ambiente: 'generale',
    load: () => import('../modules/calcolatore-percentuale/Module.svelte')
  },
  {
    id: 'convertitore-markdown',
    nome: 'Testo in Markdown',
    descrizione: 'Converte testo semplice in Markdown',
    categoria: 'Convertitori',
    icona: 'M↓',
    versione: '1.0.0',
    offline: true,
    ambiente: 'generale',
    load: () => import('../modules/convertitore-markdown/Module.svelte')
  }
];

export function modulesForEnvironment(ambiente: Ambiente): ModuleManifest[] {
  return modules.filter((modulo) => modulo.ambiente === ambiente);
}

export function findModule(ambiente: Ambiente, id: string): ModuleManifest | undefined {
  return modules.find((modulo) => modulo.ambiente === ambiente && modulo.id === id);
}
