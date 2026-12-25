<script lang="ts">
import { modules } from './core/registry';
import { loadPreferences, savePreferences, makeBackup, parseBackup } from './core/storage';
let prefs=$state(loadPreferences());
let attivo=$state(location.hash.replace('#/','')||prefs.ultimoModulo||'');
let online=$state(navigator.onLine); let messaggio=$state('');
addEventListener('online',()=>online=true); addEventListener('offline',()=>online=false);
addEventListener('hashchange',()=>attivo=location.hash.replace('#/',''));
function apri(id:string){attivo=id;prefs={...prefs,ultimoModulo:id};savePreferences(prefs);location.hash='/'+id}
function tema(){prefs={...prefs,tema:prefs.tema==='chiaro'?'scuro':'chiaro'};savePreferences(prefs)}
function esporta(){const blob=new Blob([JSON.stringify(makeBackup(prefs),null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='muse-lab-backup.json';a.click();URL.revokeObjectURL(a.href);messaggio='Backup esportato ✓'}
async function importa(e:Event){const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;try{prefs=parseBackup(await file.text());savePreferences(prefs);attivo=prefs.ultimoModulo;messaggio='Backup ripristinato ✓'}catch{messaggio='Backup non valido'}}
const modulo=$derived(modules.find(m=>m.id===attivo));
</script>
<main class:dark={prefs.tema==='scuro'}>
<header><div><p class="eyebrow">PIATTAFORMA PERSONALE · FASE 1</p><h1>MUSE LAB</h1><p class="muted">Strumenti indipendenti, semplici e offline.</p></div><div class="actions"><span class="badge">{online?'Online':'Offline — dati locali'}</span><button onclick={tema}>{prefs.tema==='chiaro'?'Tema scuro':'Tema chiaro'}</button></div></header>
{#if modulo}
<button class="back" onclick={()=>{attivo='';location.hash=''}}>← Tutti gli strumenti</button>
<modulo.component />
{:else}
<section class="cards">{#each modules as m}<button class="card" onclick={()=>apri(m.id)}><span class="icon">{m.icona}</span><small>{m.categoria}</small><strong>{m.nome}</strong><span>{m.descrizione}</span><em>{m.offline?'Disponibile offline':'Richiede rete'}</em></button>{/each}</section>
<section class="panel"><h2>Backup</h2><p class="muted">Esporta o ripristina tema e ultimo modulo usato.</p><button onclick={esporta}>Esporta backup JSON</button> <label class="file">Ripristina backup<input type="file" accept="application/json" onchange={importa}></label><p>{messaggio}</p></section>
{/if}
<footer>Aggiungi alla schermata Home da Safari: Condividi → Aggiungi alla schermata Home.</footer>
</main>
