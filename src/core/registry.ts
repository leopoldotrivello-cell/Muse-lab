import type { ModuleManifest } from './types';
import Percentuale from '../modules/calcolatore-percentuale/Module.svelte';
import Markdown from '../modules/convertitore-markdown/Module.svelte';
// Aggiungere un modulo: creare cartella in src/modules e una voce qui.
export const modules: ModuleManifest[]=[
 {id:'calcolatore-percentuale',nome:'Calcolatore percentuale',descrizione:'Percentuali e variazioni',categoria:'Calcolatori',icona:'%',versione:'1.0.0',offline:true,component:Percentuale},
 {id:'convertitore-markdown',nome:'Testo in Markdown',descrizione:'Converte testo semplice in Markdown',categoria:'Convertitori',icona:'M↓',versione:'1.0.0',offline:true,component:Markdown}
];
