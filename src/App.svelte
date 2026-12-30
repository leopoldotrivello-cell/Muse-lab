<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { ambienti, nomeAmbiente, type Ambiente } from './core/environment';
  import { findModule, modulesForEnvironment } from './core/registry';
  import { parseRoute, routeFor } from './core/router';
  import { loadPreferences, makeBackup, parseBackup, savePreferences } from './core/storage';
  import type { Preferences } from './core/types';
  import LearningWorkspace from './learning/LearningWorkspace.svelte';
  import UserGuide from './learning/UserGuide.svelte';
  import { currentProtectionState, type ProtectionState } from './learning/work-protection';

  const appVersion = __APP_VERSION__;
  const buildId = __BUILD_ID__;

  const preferenzeIniziali = loadPreferences();
  let prefs = $state<Preferences>(preferenzeIniziali);
  const routeIniziale = parseRoute(location.hash, preferenzeIniziali.ambiente);
  let ambiente = $state<Ambiente>(routeIniziale.ambiente);
  let attivo = $state(routeIniziale.moduloId);
  let componenteAttivo = $state<Component | null>(null);
  let caricamentoModulo = $state(false);
  let erroreModulo = $state('');
  let online = $state(navigator.onLine);
  let messaggio = $state('');
  let guidaAperta = $state(false);

  let aggiornamentoDisponibile = $state(false);
  let aggiornamentoRimandato = $state(false);
  let confermaAggiornamento = $state(false);
  let aggiornamentoInCorso = $state(false);
  let prontoOffline = $state(false);
  let erroreAggiornamento = $state('');
  let protezione = $state<ProtectionState>(currentProtectionState());
  let applicaAggiornamento: ((reloadPage?: boolean) => Promise<void>) | undefined;

  const moduliAmbiente = $derived(modulesForEnvironment(ambiente));
  const modulo = $derived(findModule(ambiente, attivo));
  const ComponenteAttivo = $derived(componenteAttivo);

  function salvaPreferenze(modifiche: Partial<Preferences>) {
    prefs = { ...prefs, ...modifiche };
    savePreferences(prefs);
  }

  function aggiornaRoute() {
    const route = parseRoute(location.hash, prefs.ambiente);
    ambiente = route.ambiente;
    attivo = route.moduloId;
    if (prefs.ambiente !== route.ambiente) {
      salvaPreferenze({ ambiente: route.ambiente });
    }
  }

  function cambiaAmbiente(nuovoAmbiente: Ambiente) {
    ambiente = nuovoAmbiente;
    attivo = '';
    salvaPreferenze({ ambiente: nuovoAmbiente });
    location.hash = routeFor(nuovoAmbiente).slice(1);
  }

  function apri(id: string) {
    attivo = id;
    salvaPreferenze({ ambiente, ultimoModulo: id });
    location.hash = routeFor(ambiente, id).slice(1);
  }

  function tornaAllaHome() {
    attivo = '';
    location.hash = routeFor(ambiente).slice(1);
  }

  function cambiaTema() {
    salvaPreferenze({ tema: prefs.tema === 'chiaro' ? 'scuro' : 'chiaro' });
  }

  function esporta() {
    const blob = new Blob([JSON.stringify(makeBackup(prefs), null, 2)], {
      type: 'application/json'
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'muse-lab-backup.json';
    link.click();
    URL.revokeObjectURL(link.href);
    messaggio = 'Backup esportato ✓';
  }

  async function importa(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      prefs = parseBackup(await file.text());
      savePreferences(prefs);
      ambiente = prefs.ambiente;
      attivo = prefs.ambiente === 'generale' ? prefs.ultimoModulo : '';
      location.hash = routeFor(ambiente, attivo).slice(1);
      messaggio = 'Backup ripristinato ✓';
    } catch {
      messaggio = 'Backup non valido';
    } finally {
      input.value = '';
    }
  }

  async function confermaRiavvioAggiornamento() {
    if (!applicaAggiornamento || aggiornamentoInCorso || protezione.blocked) return;
    aggiornamentoInCorso = true;
    erroreAggiornamento = '';
    try {
      await applicaAggiornamento(true);
    } catch {
      aggiornamentoInCorso = false;
      erroreAggiornamento = 'Aggiornamento non riuscito. I tuoi dati locali non sono stati modificati.';
    }
  }

  $effect(() => {
    const moduloDaCaricare = modulo;
    let annullato = false;

    if (!moduloDaCaricare) {
      componenteAttivo = null;
      caricamentoModulo = false;
      erroreModulo = '';
      return;
    }

    caricamentoModulo = true;
    erroreModulo = '';
    componenteAttivo = null;

    moduloDaCaricare
      .load()
      .then((moduloCaricato) => {
        if (!annullato) componenteAttivo = moduloCaricato.default;
      })
      .catch(() => {
        if (!annullato) erroreModulo = 'Non riesco ad aprire questo strumento. Riprova.';
      })
      .finally(() => {
        if (!annullato) caricamentoModulo = false;
      });

    return () => {
      annullato = true;
    };
  });

  onMount(() => {
    const aggiornaOnline = () => {
      online = navigator.onLine;
    };
    const gestisciVisibilita = () => {
      if (document.visibilityState === 'visible') aggiornaOnline();
    };
    const gestisciProtezione = (event: Event) => {
      protezione = (event as CustomEvent<ProtectionState>).detail;
      if (protezione.blocked) confermaAggiornamento = false;
    };

    addEventListener('online', aggiornaOnline);
    addEventListener('offline', aggiornaOnline);
    addEventListener('hashchange', aggiornaRoute);
    addEventListener('muse-lab:protection', gestisciProtezione);
    document.addEventListener('visibilitychange', gestisciVisibilita);

    let controlloAggiornamenti: number | undefined;

    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      applicaAggiornamento = registerSW({
        immediate: true,
        onNeedRefresh() {
          aggiornamentoDisponibile = true;
          aggiornamentoRimandato = false;
        },
        onOfflineReady() {
          prontoOffline = true;
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          controlloAggiornamenti = window.setInterval(
            () => void registration.update(),
            60 * 60 * 1000
          );
        },
        onRegisterError() {
          erroreAggiornamento = 'Controllo aggiornamenti non disponibile in questo momento.';
        }
      });
    }

    return () => {
      removeEventListener('online', aggiornaOnline);
      removeEventListener('offline', aggiornaOnline);
      removeEventListener('hashchange', aggiornaRoute);
      removeEventListener('muse-lab:protection', gestisciProtezione);
      document.removeEventListener('visibilitychange', gestisciVisibilita);
      if (controlloAggiornamenti) window.clearInterval(controlloAggiornamenti);
    };
  });
</script>

<main class={{ dark: prefs.tema === 'scuro' }}>
  <header>
    <div>
      <p class="eyebrow">LEARNING ENGINE PERSONALE</p>
      <h1>MUSE LAB</h1>
      <p class="muted">Comprensione, memoria, espressione e adattività — locali e offline.</p>
      <p class="version">Versione {appVersion} · build {buildId}</p>
    </div>

    <div class="actions">
      <span class={['badge', { offline: !online }]}>
        {online ? 'Online' : 'Offline — dati locali'}
      </span>
      {#if aggiornamentoDisponibile && aggiornamentoRimandato}
        <button
          class="secondary"
          onclick={() => {
            aggiornamentoRimandato = false;
            confermaAggiornamento = false;
          }}
        >
          Aggiornamento disponibile
        </button>
      {/if}
      <button class="secondary" onclick={() => (guidaAperta = !guidaAperta)}>
        {guidaAperta ? 'Chiudi guida' : 'Guida all’uso'}
      </button>
      <button onclick={cambiaTema}>
        {prefs.tema === 'chiaro' ? 'Tema scuro' : 'Tema chiaro'}
      </button>
    </div>
  </header>

  <nav class="environment-switcher" aria-label="Ambiente di lavoro">
    {#each ambienti as item}
      <button
        class={{ active: ambiente === item.id }}
        aria-pressed={ambiente === item.id}
        onclick={() => cambiaAmbiente(item.id)}
      >
        <strong>{item.nome}</strong>
        <span>{item.descrizione}</span>
      </button>
    {/each}
  </nav>

  {#if aggiornamentoDisponibile && !aggiornamentoRimandato}
    <section class="notice update" aria-live="polite">
      <div>
        <strong>Aggiornamento disponibile</strong>
        <p>
          Puoi continuare a lavorare e rimandarlo. MUSE LAB si riavvierà soltanto dopo la tua
          conferma.
        </p>
        {#if protezione.blocked}
          <p><strong>Riavvio bloccato:</strong> completa o proteggi prima l’attività in corso ({protezione.reasons.join(', ')}).</p>
        {/if}
        {#if confermaAggiornamento}
          <p><strong>Confermi il riavvio per applicare l’aggiornamento?</strong></p>
        {/if}
        {#if erroreAggiornamento}
          <p class="error">{erroreAggiornamento}</p>
        {/if}
      </div>
      <div class="notice-actions">
        {#if confermaAggiornamento}
          <button
            class="secondary"
            disabled={aggiornamentoInCorso}
            onclick={() => (confermaAggiornamento = false)}
          >
            Annulla
          </button>
          <button disabled={aggiornamentoInCorso || protezione.blocked} onclick={confermaRiavvioAggiornamento}>
            {aggiornamentoInCorso ? 'Aggiornamento…' : 'Conferma riavvio'}
          </button>
        {:else}
          <button
            class="secondary"
            onclick={() => {
              aggiornamentoRimandato = true;
            }}
          >
            Rimanda
          </button>
          <button disabled={protezione.blocked} onclick={() => (confermaAggiornamento = true)}>Aggiorna ora</button>
        {/if}
      </div>
    </section>
  {:else if prontoOffline}
    <section class="notice" aria-live="polite">
      <div>
        <strong>Pronto per l’uso offline</strong>
        <p>La versione attuale di MUSE LAB è disponibile anche senza connessione.</p>
      </div>
      <button class="secondary" onclick={() => (prontoOffline = false)}>Chiudi</button>
    </section>
  {/if}

  {#if guidaAperta}
    <UserGuide {ambiente} onClose={() => (guidaAperta = false)} />
  {:else if modulo}
    <button class="back" onclick={tornaAllaHome}>← Ambiente {nomeAmbiente(ambiente)}</button>

    {#if caricamentoModulo}
      <section class="panel" aria-live="polite">
        <h2>{modulo.nome}</h2>
        <p class="muted">Caricamento…</p>
      </section>
    {:else if erroreModulo}
      <section class="panel" aria-live="polite">
        <h2>{modulo.nome}</h2>
        <p class="error">{erroreModulo}</p>
      </section>
    {:else if ComponenteAttivo}
      <ComponenteAttivo />
    {/if}
  {:else}
    <LearningWorkspace {ambiente} />

    {#if ambiente === 'generale'}
      <section class="cards" aria-label="Strumenti dell’ambiente Generale">
        {#each moduliAmbiente as moduloDisponibile}
          <button class="card" onclick={() => apri(moduloDisponibile.id)}>
            <span class="icon">{moduloDisponibile.icona}</span>
            <small>{moduloDisponibile.categoria}</small>
            <strong>{moduloDisponibile.nome}</strong>
            <span>{moduloDisponibile.descrizione}</span>
            <em>{moduloDisponibile.offline ? 'Disponibile offline' : 'Richiede rete'}</em>
          </button>
        {/each}
      </section>

      <section class="panel">
        <h2>Backup preferenze</h2>
        <p class="muted">Esporta o ripristina tema, ambiente e ultimo modulo usato. Il backup completo dei dati di apprendimento è in Knowledge Export.</p>
        <div class="panel-actions">
          <button onclick={esporta}>Esporta backup preferenze JSON</button>
          <label class="file">
            Ripristina preferenze
            <input type="file" accept="application/json,.json" onchange={importa} />
          </label>
        </div>
        {#if messaggio}
          <p aria-live="polite">{messaggio}</p>
        {/if}
      </section>
    {/if}
  {/if}

  <footer>
    MUSE LAB {appVersion} · build {buildId} · Ambiente {nomeAmbiente(ambiente)}
  </footer>
</main>
